// `cogito archive run` against a stand-in for gcloud that answers the way the real one does.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../scripts/cloud/cogito.sh', import.meta.url));
const GCLOUD = `#!/usr/bin/env bash
at() { echo "\${1/gs:\\/\\/b/$BUCKET}"; }
case $2 in
  cp) [ "$MODE" = denied ] && { echo "ERROR: 403 no access" >&2; exit 1; }
      [ -e "$(at "$4")" ] && { echo "ERROR: may not replace a file" >&2; exit 1; }
      cp "$3" "$(at "$4")"; [ "$MODE" = damaged ] && echo x >> "$(at "$4")"; exit 0 ;;
  hash) f=$(at "\${@: -1}"); [ -f "$f" ] || { echo "ERROR: (gcloud.storage.hash) No URLS matched." >&2; exit 1; }
      printf -- '---\\ndigest_format: hex\\nmd5_hash: %s\\nurl: x\\n' "$(md5sum "$f" | cut -c1-32)" ;;
esac
`;

function server() {
  const dir = mkdtempSync(join(tmpdir(), 'cogita-archive-'));
  for (const d of ['bin', 'data/signatures', 'bucket/signatures']) mkdirSync(join(dir, d), { recursive: true });
  writeFileSync(join(dir, 'bin/gcloud'), GCLOUD, { mode: 0o755 });
  writeFileSync(join(dir, 'bin/id'), '#!/bin/sh\necho 0\n', { mode: 0o755 });
  writeFileSync(join(dir, 'data/archive.txt'), 'gs://b\n');
  for (let i = 0; i < 4; i++) writeFileSync(join(dir, `data/signatures/00000${i}001-00000${i + 1}000.sig`), `signatures ${i}`);
  return {
    run: (mode = '') => spawnSync('bash', [script, 'archive', 'run', '0'], { encoding: 'utf8', env: { ...process.env, PATH: `${dir}/bin:${process.env.PATH}`, BUCKET: `${dir}/bucket`, COGITO_DATA_DIR: `${dir}/data`, COGITO_ETC: dir, MODE: mode } }),
    here: () => readdirSync(join(dir, 'data/signatures')).length,
    archived: (i: number) => join(dir, `bucket/signatures/00000${i}001-00000${i + 1}000.sig`),
  };
}

test('archive: moves old files to an empty bucket and keeps the newest two', { skip: process.platform !== 'linux' }, () => {
  const s = server();
  const r = s.run();
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /2 files moved/);
  assert.equal(s.here(), 2);
  for (const i of [0, 1]) assert.equal(readFileSync(s.archived(i), 'utf8'), `signatures ${i}`);
  assert.match(s.run().stdout, /0 files moved/);
});

test('archive: a file already uploaded is confirmed, not sent again', { skip: process.platform !== 'linux' }, () => {
  const s = server();
  writeFileSync(s.archived(0), 'signatures 0');
  assert.match(s.run().stdout, /2 files moved/);
});

test('archive: nothing leaves the server when the upload fails or the copy differs, and it says why', { skip: process.platform !== 'linux' }, () => {
  const denied = server();
  const r = denied.run('denied');
  assert.equal(r.status, 1);
  assert.match(r.stdout, /403 no access[^]*stays here/);
  assert.equal(denied.here(), 4);
  assert.ok(!existsSync(denied.archived(0)));
  const damaged = server();
  assert.match(damaged.run('damaged').stdout, /could not be confirmed/);
  assert.equal(damaged.here(), 4);
});
