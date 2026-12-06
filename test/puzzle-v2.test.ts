// Puzzle generator versioning: v1 is frozen (replay safety) and v2 adds three new families.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generatePuzzleAtVersion, generatePuzzleWithAnswer, puzzleVersionForRound } from '../src/core/puzzle.ts';
import { sha3Bytes } from '../src/core/crypto.ts';
import { PARAMS } from '../src/core/params.ts';

test('puzzle v1 is frozen: 500 known seeds give byte-identical puzzles', () => {
  // Golden hash captured from the v0.4.0 generator before v2 was added.
  const all: string[] = [];
  for (let i = 0; i < 500; i++) {
    const { version: _v, ...p } = generatePuzzleAtVersion(`seed-${i}`, 1);
    all.push(JSON.stringify(p));
  }
  assert.equal(Buffer.from(sha3Bytes(all.join('\n'))).toString('hex'), 'd1904523cb18e7f38de22e613990afcedf6ae032e41213b6a2e3e2a52c024729');
});

test('rounds before the activation round use v1; from it on, v2', () => {
  const at = PARAMS.puzzleV2FromRound;
  assert.equal(at, 25_000, 'testnet activation round must not move (it is consensus)');
  assert.equal(puzzleVersionForRound(0), 1);
  assert.equal(puzzleVersionForRound(at - 1), 1);
  assert.equal(puzzleVersionForRound(at), 2);
  assert.equal(generatePuzzleWithAnswer('abc', at - 1).version, 1);
  assert.deepEqual(generatePuzzleWithAnswer('abc', at), generatePuzzleAtVersion('abc', 2));
});

test('v2 is deterministic, varied and includes the new families', () => {
  const kinds = new Map<string, number>();
  for (let i = 0; i < 2000; i++) {
    const a = generatePuzzleAtVersion(`v2-${i}`, 2);
    assert.deepEqual(a, generatePuzzleAtVersion(`v2-${i}`, 2));
    assert.ok(a.plainAnswer.length > 0 && a.plainAnswer.length < 40, `odd answer ${a.plainAnswer}`);
    assert.ok(a.prompt.length < 700, 'puzzles stay short (a few hundred tokens)');
    assert.ok([1, 2, 3].includes(a.difficulty));
    kinds.set(a.kind, (kinds.get(a.kind) ?? 0) + 1);
  }
  for (const k of ['unit-conversion', 'code-output', 'relationship', 'word-arithmetic', 'calendar']) assert.ok(kinds.has(k), `missing ${k}`);
});

test('relationship answers are names that appear in the prompt', () => {
  let seen = 0;
  for (let i = 0; seen < 50; i++) {
    const p = generatePuzzleAtVersion(`rel-${i}`, 2);
    if (p.kind !== 'relationship') continue;
    seen++;
    assert.ok(p.prompt.toLowerCase().includes(`${p.plainAnswer} is a parent of`) || p.prompt.toLowerCase().includes(`of ${p.plainAnswer}.`));
  }
});
