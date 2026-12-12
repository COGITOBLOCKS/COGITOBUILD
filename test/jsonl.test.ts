import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readLines } from '../src/node/jsonl.ts';

const tmp = () => join(mkdtempSync(join(tmpdir(), 'cogita-jsonl-')), 'blocks.jsonl');

test('saved chain: lines come back whole, even across chunks and with multi-byte characters', () => {
  const file = tmp();
  const lines = [
    JSON.stringify({ height: 1, memo: 'plain' }),
    JSON.stringify({ height: 2, memo: 'é'.repeat(37) + '🚀 ' + 'x'.repeat(100) }), // longer than a chunk, split mid-character
    JSON.stringify({ height: 3, memo: '' }),
  ];
  writeFileSync(file, lines.join('\n') + '\n\n');
  appendFileSync(file, JSON.stringify({ height: 4 }) + '\r\n' + JSON.stringify({ height: 5 })); // CRLF, no final newline
  for (const chunk of [1, 2, 3, 7, 16, 64, 1 << 20]) {
    assert.deepEqual(
      [...readLines(file, chunk)].map((l) => JSON.parse(l).height),
      [1, 2, 3, 4, 5],
      `chunk size ${chunk}`,
    );
    assert.equal([...readLines(file, chunk)][1], lines[1], `chunk size ${chunk}`);
  }
});

test('saved chain: an empty file has no lines', () => {
  const file = tmp();
  writeFileSync(file, '');
  assert.deepEqual([...readLines(file)], []);
});
