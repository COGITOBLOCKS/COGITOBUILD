// Mining hub: anyone can mine with any AI through a hosted, mining-only key that their own
// root key authorises. The hub commits answers and reveals them automatically; it can never move coins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Net, DAY } from './helpers.ts';
import { Hub, cleanAnswer } from '../src/node/hub.ts';
import { newMnemonic, mnemonicToEntropyHex, deriveKey } from '../src/core/keys.ts';
import { keyPairFromSeed, generateKeyPair } from '../src/core/crypto.ts';
import { buildTxFor } from '../src/core/tx.ts';
import { generatePuzzleWithAnswer } from '../src/core/puzzle.ts';
import { Chain } from '../src/core/chain.ts';
import { PARAMS } from '../src/core/params.ts';

function setup() {
  const net = new Net();
  const dir = mkdtempSync(join(tmpdir(), 'cogito-hub-'));
  const hub = new Hub(net.chain, dir, (tx) => net.chain.submitTx(tx));
  const root = deriveKey(mnemonicToEntropyHex(newMnemonic()), 'root');
  const step = () => { const b = net.block(); hub.tick(); return b; };
  return { net, hub, root, dir, step };
}

function authorise(net: Net, root: ReturnType<typeof deriveKey>, publicKey: string, days = 30) {
  const r = net.submit(root.address, root, { type: 'key_add', role: 'mining', alg: 'ML-DSA-87', publicKey, expiresAt: Date.now() + days * DAY, label: 'Hosted mining (any AI)' });
  assert.ok(r.ok, JSON.stringify(r));
}

test('hub: join, authorise with the root key, answer, auto-reveal, get paid', () => {
  const { net, hub, root, step } = setup();
  const j = hub.join(root.address);
  assert.match(j.token, /^[0-9a-f]{40}$/);
  assert.equal(hub.readiness(j.token).ready, false, 'not ready before the root key authorises it');
  assert.throws(() => hub.answer(j.token, '1'), /not switched on/);

  authorise(net, root, j.mining.publicKey);
  step();
  assert.equal(hub.readiness(j.token).ready, true);

  net.toRoundStart();
  const round = Chain.commitRound(net.chain.height + 1);
  const answer = generatePuzzleWithAnswer(net.chain.puzzleSeed(round)!, round).plainAnswer;
  const r = hub.answer(j.token, `Final answer: **${answer}**`, { client: 'test', model: 'test-model' }, round);
  assert.equal(r.round, round);
  assert.throws(() => hub.answer(j.token, answer), /already answered/);
  for (let i = 0; i < PARAMS.roundBlocks * 2; i++) step();

  const res = net.chain.rounds.get(round)!;
  assert.ok(res, 'round settled');
  assert.ok(res.solvers.some((s) => s.address === root.address), 'hub-mined answer was correct and paid');
  const s = hub.summary(j.token);
  assert.equal(s.recentRounds[0].status, 'correct');
  assert.ok(s.balanceUnits > 0);
  assert.equal(s.miningEnabled, true);
});

test('hub: an answer for a closed round is never applied to the next puzzle', () => {
  const { net, hub, root, step } = setup();
  const j = hub.join(root.address);
  authorise(net, root, j.mining.publicKey);
  step();
  net.toRoundStart();
  const round = Chain.commitRound(net.chain.height + 1);
  assert.throws(() => hub.answer(j.token, '42', {}, round - 1), /has closed/);
  assert.throws(() => hub.answer(j.token, '42', {}, round + 5), /not opened yet/);
});

test('hub: the hosted key can only mine, never move coins', () => {
  const { net, hub, root, step } = setup();
  net.fund(root.address);
  step();
  const j = hub.join(root.address);
  authorise(net, root, j.mining.publicKey);
  step();
  const seed = (hub as any).data.users[j.token].seed as string;
  const miningKey = keyPairFromSeed(seed, 'ML-DSA-87');
  const thief = generateKeyPair();
  const tx = buildTxFor(root.address, miningKey, net.chain.getAccount(root.address).pendingNonce, { type: 'transfer', to: thief.address, amount: 1 }, net.chain.genesisHash, { keyKnown: true });
  const r = net.chain.submitTx(tx);
  assert.equal(r.ok, false);
  for (const payload of [{ type: 'name_claim', name: 'stolen' }, { type: 'set_referrer', referrer: thief.address }] as const) {
    const t = buildTxFor(root.address, miningKey, net.chain.getAccount(root.address).pendingNonce, payload as any, net.chain.genesisHash, { keyKnown: true });
    assert.equal(net.chain.submitTx(t).ok, false, `${payload.type} must be refused`);
  }
});

test('hub: expired or revoked keys stop mining; state survives a restart', () => {
  const { net, hub, root, dir, step } = setup();
  const j = hub.join(root.address);
  authorise(net, root, j.mining.publicKey);
  step();
  assert.equal(hub.readiness(j.token).ready, true);
  const reloaded = new Hub(net.chain, dir, (tx) => net.chain.submitTx(tx));
  assert.equal(reloaded.readiness(j.token).ready, true, 'tokens and keys persist in hub.json');
  const keyAddr = (hub as any).data.users[j.token].address as string;
  assert.ok(net.submit(root.address, root, { type: 'key_remove', key: keyAddr }).ok);
  step();
  assert.equal(hub.readiness(j.token).ready, false, 'revoked by the root key');
  assert.equal(hub.user('not-a-token'), null);
  assert.throws(() => hub.join('cog87_nope'), /invalid account/);
});

test('cleanAnswer accepts what people paste from AI apps', () => {
  assert.equal(cleanAnswer('42'), '42');
  assert.equal(cleanAnswer('**42**'), '42');
  assert.equal(cleanAnswer('`Paris`'), 'Paris');
  assert.equal(cleanAnswer('Answer: 17'), '17');
  assert.equal(cleanAnswer('The puzzle asks for X.\nSo we add them.\nFinal answer: 1,024'), '1,024');
  assert.equal(cleanAnswer('Let me think.\n\n12'), '12');
  assert.equal(cleanAnswer('  "seven"  '), 'seven');
});
