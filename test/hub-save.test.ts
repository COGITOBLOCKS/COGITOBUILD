// hub.json: many answers, few writes, and nothing lost on a normal stop.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { Hub } from '../src/node/hub.ts';
import { generatePuzzleWithAnswer } from '../src/core/puzzle.ts';
import { DAY, Net, newAccount } from './helpers.ts';

function setup(people: number) {
  const net = new Net();
  const dir = mkdtempSync(join(tmpdir(), 'cogita-save-'));
  const make = () => new Hub(net.chain, dir, (tx) => net.chain.submitTx(tx));
  const hub = make();
  const tokens = Array.from({ length: people }, () => {
    const { root } = newAccount();
    net.fund(root.address);
    net.block();
    const j = hub.join(root.address);
    assert.ok(net.submit(root.address, root, { type: 'key_add', role: 'mining', alg: j.mining.alg, publicKey: j.mining.publicKey, expiresAt: Date.now() + 30 * DAY }).ok);
    net.block();
    hub.tick();
    return j.token;
  });
  const file = join(dir, 'hub.json');
  const saved = (token: string) => (JSON.parse(readFileSync(file, 'utf8')).commits[token] ?? []) as { round: number; salt: string }[];
  const answerAll = () => {
    net.toRoundStart();
    const { commitRound: r } = net.chain.miningStatus();
    for (const t of tokens) hub.answer(t, generatePuzzleWithAnswer(net.chain.puzzleSeed(r)!, r).plainAnswer);
  };
  return { net, hub, make, tokens, file, saved, answerAll };
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('answers wait for one shared write, which happens by itself', async () => {
  const s = setup(5);
  const before = statSync(s.file).ino; // each write puts a new file in place
  s.answerAll();
  assert.equal(statSync(s.file).ino, before);
  for (let i = 0; i < 40 && !s.saved(s.tokens[4]).length; i++) await wait(100);
  for (const t of s.tokens) assert.equal(s.saved(t).length, 1);
  assert.equal(statSync(s.file).mode & 0o777, 0o600);
  assert.ok(!existsSync(`${s.file}.next`));
});

test('flush saves waiting answers, and a restarted hub reveals them', () => {
  const s = setup(2);
  s.answerAll();
  s.hub.flush();
  const again = s.make();
  for (let i = 0; i < 4; i++) { s.net.block(); again.tick(); }
  for (const t of s.tokens) assert.equal(again.rounds(t)[0].status, 'correct');
});

test('an older background write never replaces a newer one', async () => {
  const s = setup(1);
  s.answerAll();
  const h = s.hub as unknown as { saveInBackground(): Promise<void>; data: { commits: Record<string, unknown[]> } };
  const slow = h.saveInBackground();
  h.data.commits[s.tokens[0]].push({ round: 999 });
  s.hub.flush();
  await slow;
  assert.equal(s.saved(s.tokens[0]).at(-1)!.round, 999);
  assert.ok(!existsSync(`${s.file}.next`));
});
