// scripts/cloud/setup.sh on a stand-in server: an update must leave the running version alone until the new one is
// built and has been seen to start. On 1 January 2027 a restart in the middle of an update took the node down.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = readFileSync(fileURLToPath(new URL('../scripts/cloud/setup.sh', import.meta.url)), 'utf8');
const linux = { skip: process.platform !== 'linux' };

function server() {
  const dir = mkdtempSync(join(tmpdir(), 'cogita-setup-'));
  const put = (file: string, text: string, mode = 0o644) => {
    mkdirSync(dirname(join(dir, file)), { recursive: true });
    writeFileSync(join(dir, file), text, { mode });
  };
  const git = (...args: string[]) => execFileSync('git', ['-C', join(dir, 'repo'), '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });
  const release = (version: string, file = 'src/node/server.ts') => {
    put(`repo/${file}`, version);
    git('add', '-A');
    git('commit', '-qm', version);
  };
  const tool = (name: string, body: string) => put(`bin/${name}`, `#!/bin/bash\n${body}\n`, 0o755);
  tool('id', 'echo 0');
  tool('chown', 'exit 0');
  tool('apt-get', 'exit 0');
  tool('cloudflared', 'echo cloudflared');
  tool('install', 'a=(); while [ $# -gt 0 ]; do case $1 in -o|-g) shift 2 ;; *) a+=("$1"); shift ;; esac; done; exec /usr/bin/install "${a[@]}"');
  tool('runuser', 'shift 3; exec "$@"');
  tool('npm', 'if [ "$1" = run ]; then mkdir -p dist; echo page > dist/index.html; fi');
  // Each restart notes which version the node would start, and whether its programs are there.
  tool('systemctl', `if [ "$1" = restart ]; then echo "$2 $(cat ${dir}/opt/cogito/src/node/server.ts) $(ls ${dir}/opt/cogito/native/*/target/release | grep -c '^cogita')" >> ${dir}/restarts; fi; [ "$1" != is-enabled ]`);
  tool('node', `[ "$1" = -v ] && { echo v24.0.0; exit; }; grep -q broken src/node/server.ts && { echo "Error: no program"; exit 1; }; echo "$COGITO_PEER $COGITO_DATA" > ${dir}/trial; exec sleep 100`);
  tool('curl', `case "\${@: -1}" in *:7777/*) exit 0 ;; *:7790/*) [ -f ${dir}/trial ] ;; *) exit 1 ;; esac`);
  // While the programs are built, the version in place must still be the old one.
  put('home/cogito/.cargo/bin/cargo', `#!/bin/bash
[ -e ${dir}/opt/cogito/src ] && cat ${dir}/opt/cogito/src/node/server.ts >> ${dir}/during
[ -e ${dir}/no-build ] && { echo "error: could not compile"; exit 1; }
p=$(basename "$(dirname "\${@: -1}")"); mkdir -p native/$p/target/release; echo x > native/$p/target/release/cogita-$p; chmod +x native/$p/target/release/cogita-$p
`, 0o755);
  mkdirSync(join(dir, 'repo'));
  mkdirSync(join(dir, 'usr/local/bin'), { recursive: true });
  mkdirSync(join(dir, 'etc/systemd/system'), { recursive: true });
  for (const f of ['src/core/x', 'native/dovetail/Cargo.toml', 'native/private/Cargo.toml', 'package.json', 'package-lock.json', 'website/package.json', 'scripts/cloud/cogito.sh', '.gitignore']) put(`repo/${f}`, f === '.gitignore' ? 'target/\ndist/\n' : 'x');
  git('init', '-q', '-b', 'main');
  release('one');
  put('var/lib/cogito/genesis.json', '{}');
  put('setup.sh', script.replace(/(?<![\w.])\/(opt|var\/lib|etc|home|usr\/local|swapfile)\b/g, `${dir}/$1`));
  const read = (f: string) => (existsSync(join(dir, f)) ? readFileSync(join(dir, f), 'utf8').trim() : '');
  return {
    put, read, release,
    has: (f: string) => existsSync(join(dir, f)),
    forget: (...f: string[]) => f.forEach((x) => rmSync(join(dir, x), { force: true })),
    // Through a pipe, as `cogito update` runs it.
    update: () => spawnSync('bash', [], { input: readFileSync(join(dir, 'setup.sh')), encoding: 'utf8', env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, COGITO_REPO: `file://${dir}/repo` } }),
  };
}
const installed = () => {
  const s = server();
  const r = s.update();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(s.read('restarts'), 'cogito-node.service one 2');
  s.forget('restarts', 'during', 'trial');
  return s;
};

test('cloud setup: an update is built beside the running version, tried, and restarts the node once', linux, () => {
  const s = installed();
  s.release('two');
  const r = s.update();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.equal(s.read('during'), 'oneone'); // a restart during either build would have started the old version
  assert.match(s.read('trial'), /^http:\/\/127\.0\.0\.1:7777 \S+$/);
  assert.ok(!s.read('trial').endsWith('/var/lib/cogito')); // never on the real chain
  assert.equal(s.read('restarts'), 'cogito-node.service two 2');
  assert.equal(s.read('opt/cogito.previous/src/node/server.ts'), 'one');
  assert.ok(!s.has('opt/cogito.next'));
  assert.match(s.read('etc/needrestart/conf.d/cogito.conf'), /override_rc.*cogito-.*= 0;/);
});

test('cloud setup: a build that fails leaves the running version alone', linux, () => {
  const s = installed();
  s.release('two');
  s.put('no-build', '');
  assert.notEqual(s.update().status, 0);
  assert.equal(s.read('opt/cogito/src/node/server.ts'), 'one');
  assert.equal(s.read('restarts'), '');
  s.forget('no-build');
  assert.equal(s.update().status, 0); // and the next try works
  assert.equal(s.read('restarts'), 'cogito-node.service two 2');
});

test('cloud setup: a version that does not start never replaces the running one, and it says why', linux, () => {
  const s = installed();
  s.release('broken');
  const r = s.update();
  assert.equal(r.status, 1);
  assert.match(r.stdout, /nothing was changed[^]*Error: no program/);
  assert.equal(s.read('opt/cogito/src/node/server.ts'), 'one');
  assert.equal(s.read('restarts'), '');
});

test('cloud setup: a change the node does not run needs no restart', linux, () => {
  const s = installed();
  s.release('notes', 'docs/notes.md');
  assert.equal(s.update().status, 0);
  assert.equal(s.read('opt/cogito/docs/notes.md'), 'notes');
  assert.equal(s.read('restarts'), '');
  assert.equal(s.read('during'), '');
});
