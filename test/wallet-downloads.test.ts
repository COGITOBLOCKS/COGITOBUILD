// The Windows and Mac desktop app (apps/desktop) and the download links that point to its releases.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const json = (p: string) => JSON.parse(read(p));

const FILES = ['Cogita-Wallet-Windows-Setup.exe', 'Cogita-Wallet-Mac.dmg', 'Cogita-Wallet-Chrome-Extension.zip'];
const LATEST = 'https://github.com/COGITOBLOCKS/COGITOBUILD/releases/latest/download/';

test('the release workflow publishes the files the website links to', () => {
  const workflow = read('.github/workflows/wallet-release.yml');
  for (const f of FILES) {
    assert.ok(workflow.includes(f), `workflow builds ${f}`);
    for (const page of ['website/src/data/cogitaData.ts', 'src/node/public/links.js', 'src/node/public/wallet.html', 'apps/desktop/README.md']) {
      const text = read(page);
      // cogitaData.ts builds the address from a constant, so check the file name there.
      assert.ok(text.includes(LATEST + f) || (page.endsWith('.ts') && text.includes(`/latest/download/${f}`)), `${page} links to ${f}`);
    }
  }
  assert.ok(workflow.includes('SHA256SUMS.txt'), 'checksums are published');
  assert.match(workflow, /if: \$\{\{ !cancelled\(\) && github\.event_name != 'pull_request' && github\.ref == 'refs\/heads\/main' && needs\.extension\.result == 'success' && needs\.windows\.result == 'success' \}\}/, 'pull requests never publish');
});

test('the desktop app gives the page no access to the computer', () => {
  const conf = json('apps/desktop/src-tauri/tauri.conf.json');
  assert.equal(conf.identifier, 'com.cogitachain.wallet');
  assert.equal(conf.version, '../../../package.json', 'version follows the root package.json');
  assert.equal(conf.app.withGlobalTauri, false);
  assert.ok(!existsSync(join(ROOT, 'apps/desktop/src-tauri/capabilities')), 'no capabilities: no commands or plugins for the page');
  const csp: string = conf.app.security.csp;
  assert.match(csp, /script-src 'self';/);
  assert.match(csp, /object-src 'none'/);
  assert.doesNotMatch(csp, /unsafe-(inline|eval)/);
  for (const icon of conf.bundle.icon) assert.ok(existsSync(join(ROOT, 'apps/desktop/src-tauri', icon)), `${icon} exists`);
});

test('Windows and Mac builds are configured separately', () => {
  const win = json('apps/desktop/windows/tauri.windows.conf.json');
  assert.deepEqual(win.bundle.targets, ['nsis']);
  assert.equal(win.bundle.windows.nsis.installMode, 'currentUser');
  const mac = json('apps/desktop/mac/tauri.macos.conf.json');
  assert.equal(mac.bundle.macOS.signingIdentity, '-', 'ad-hoc signed so it runs on Apple silicon without a certificate');
  assert.equal(mac.bundle.macOS.hardenedRuntime, true);
  const scripts = json('apps/desktop/package.json').scripts;
  assert.match(scripts['build:windows'], /windows\/tauri\.windows\.conf\.json/);
  assert.match(scripts['build:mac'], /universal-apple-darwin/);
  assert.match(scripts['build:mac'], /mac\/tauri\.macos\.conf\.json/);
});

test('the wallet treats the desktop app as an app, not the website', () => {
  const main = read('src/wallet-app/main.ts');
  assert.match(main, /const IS_DESKTOP = location\.protocol === 'tauri:' \|\| location\.hostname === 'tauri\.localhost';/);
  assert.match(main, /const IS_APP = IS_DESKTOP \|\|/);
});
