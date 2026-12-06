import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, keyPairFromSeed, addressFromPublicKey } from '../src/core/crypto.ts';
import { buildTx, checkTxStateless, makeCommitment } from '../src/core/tx.ts';
import { Chain, type Genesis } from '../src/core/chain.ts';
import { generatePuzzle, generatePuzzleWithAnswer, checkAnswer } from '../src/core/puzzle.ts';
import { PARAMS } from '../src/core/params.ts';
import { randomHex } from '../src/core/crypto.ts';

function setup() {
  const validator = generateKeyPair();
  const faucet = generateKeyPair();
  const genesis: Genesis = {
    chainId: PARAMS.chainId,
    timestamp: 0,
    message: 'test',
    validators: [{ address: validator.address, alg: validator.alg, publicKey: validator.publicKey }],
    allocations: [{ address: faucet.address, units: 1_000_000_000 }],
  };
  return { chain: new Chain(genesis), validator, faucet, genesis };
}

test('keys are deterministic from seed and addresses carry the algorithm tag', () => {
  const k = generateKeyPair('ML-DSA-87');
  const k2 = keyPairFromSeed(k.seed, 'ML-DSA-87');
  assert.equal(k.address, k2.address);
  assert.match(k.address, /^cog87_[0-9a-f]{64}_[a-z0-9]{4}$/);
  const k65 = keyPairFromSeed(k.seed, 'ML-DSA-65');
  assert.match(k65.address, /^cog65_/);
  assert.equal(addressFromPublicKey(k65.publicKey, 'ML-DSA-65'), k65.address);
});

const G = 'a'.repeat(64);

test('signed transactions verify, tampered ones do not', () => {
  const a = generateKeyPair();
  const b = generateKeyPair();
  const tx = buildTx(a, 0, { type: 'transfer', to: b.address, amount: 5 }, G);
  assert.equal(checkTxStateless(tx), null);
  const tampered = { ...tx, payload: { type: 'transfer' as const, to: b.address, amount: 5000 } };
  assert.equal(checkTxStateless(tampered), 'invalid signature');
  const wrongKey = { ...tx, publicKey: b.publicKey };
  assert.equal(checkTxStateless(wrongKey), 'invalid signature');
});

test('puzzles are deterministic and checkable', () => {
  const seed = randomHex();
  assert.deepEqual(generatePuzzle(seed, 0), generatePuzzle(seed, 0));
  const p = generatePuzzleWithAnswer(seed, 0);
  assert.ok(checkAnswer(seed, 0, p.plainAnswer));
  assert.ok(checkAnswer(seed, 0, ` ${p.plainAnswer.toUpperCase()}. `));
  const kinds = new Set(Array.from({ length: 200 }, () => generatePuzzle(randomHex(), 0).kind.split('-')[0]));
  assert.ok(kinds.size >= 5, `expected variety, got ${[...kinds]}`);
});

test('full mining round: commit, reveal, settle, reward split, replay matches', () => {
  const { chain, validator, faucet, genesis } = setup();
  const alice = generateKeyPair();
  const bob = generateKeyPair();
  const carol = generateKeyPair();
  const R = PARAMS.roundBlocks;

  // Fund alice from the faucet.
  assert.deepEqual(chain.submitTx(buildTx(faucet, 0, { type: 'transfer', to: alice.address, amount: 2_000_000 }, chain.genesisHash)).ok, true);
  chain.produceBlock(validator); // height 1, commit window of round 0
  assert.equal(chain.getAccount(alice.address).balance, 2_000_000);

  const status = chain.miningStatus();
  assert.equal(status.commitRound, 0);
  const answer = generatePuzzleWithAnswer(chain.puzzleSeed(0)!, 0).plainAnswer;
  const salts = { a: randomHex(), b: randomHex(), c: randomHex() };
  chain.submitTx(buildTx(alice, 0, { type: 'commit', round: 0, commitment: makeCommitment(0, answer, alice.address, salts.a), agent: { model: 'claude-test', client: 'test' } }, chain.genesisHash));
  chain.submitTx(buildTx(bob, 0, { type: 'commit', round: 0, commitment: makeCommitment(0, answer, bob.address, salts.b), agent: { model: 'gpt-test' } }, chain.genesisHash));
  chain.submitTx(buildTx(carol, 0, { type: 'commit', round: 0, commitment: makeCommitment(0, 'wrong', carol.address, salts.c) }, chain.genesisHash));
  while (chain.height < R) chain.produceBlock(validator); // close commit window

  // Reveal window: copying alice's answer into a new commit is impossible now (window closed).
  const late = chain.submitTx(buildTx(generateKeyPair(), 0, { type: 'commit', round: 0, commitment: randomHex() }, chain.genesisHash));
  assert.equal(late.ok, false);

  chain.submitTx(buildTx(alice, 1, { type: 'reveal', round: 0, answer, salt: salts.a }, chain.genesisHash));
  chain.submitTx(buildTx(bob, 1, { type: 'reveal', round: 0, answer, salt: salts.b }, chain.genesisHash));
  chain.submitTx(buildTx(carol, 1, { type: 'reveal', round: 0, answer: 'wrong', salt: salts.c }, chain.genesisHash));
  // A reveal that doesn't match its commitment is rejected.
  const bad = chain.submitTx(buildTx(carol, 1, { type: 'reveal', round: 0, answer, salt: salts.c }, chain.genesisHash));
  assert.equal(bad.ok, false);
  while (chain.height < 2 * R) chain.produceBlock(validator);

  const result = chain.rounds.get(0)!;
  assert.equal(result.commits, 3);
  assert.equal(result.reveals, 3);
  assert.equal(result.solvers.length, 2);
  const each = PARAMS.roundRewardUnits / 2;
  assert.equal(chain.getAccount(alice.address).balance, 2_000_000 + each);
  assert.equal(chain.getAccount(bob.address).balance, each);
  assert.equal(chain.getAccount(carol.address).balance, 0);
  const lb = chain.leaderboard();
  assert.equal(lb.agents.find((a) => a.agent === 'claude-test (via test)')?.solves, 1);
  assert.equal(chain.miners.get(alice.address)?.genesisMiner, true);
  // Anti-Sybil: bob held nothing when he committed, so he shares the reward but gets no points or badge.
  assert.equal(chain.miners.get(bob.address)?.genesisMiner, false);
  assert.equal(chain.miners.get(bob.address)?.points, 0);
  assert.ok((chain.miners.get(alice.address)?.points ?? 0) > 0);

  // An independent node replaying the blocks reaches the same state.
  const replica = new Chain(genesis);
  for (const b of chain.blocks) replica.applyBlock(b);
  assert.equal(replica.stateRoot(), chain.stateRoot());
  assert.equal(replica.tipHash, chain.tipHash);

  // A forged block is rejected.
  const forged = { ...chain.blocks[0], stateRoot: 'f'.repeat(64) };
  assert.throws(() => new Chain(genesis).applyBlock(forged));
});

test('retired signature algorithms are rejected', () => {
  const k = generateKeyPair('ML-DSA-65');
  const tx = buildTx(k, 0, { type: 'transfer', to: k.address, amount: 1 }, G);
  const saved = [...PARAMS.allowedSignatureAlgs];
  PARAMS.allowedSignatureAlgs.splice(0, PARAMS.allowedSignatureAlgs.length, 'ML-DSA-87');
  try {
    assert.match(checkTxStateless(tx) ?? '', /not allowed/);
  } finally {
    PARAMS.allowedSignatureAlgs.splice(0, PARAMS.allowedSignatureAlgs.length, ...saved);
  }
});
