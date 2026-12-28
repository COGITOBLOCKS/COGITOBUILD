// What the node lets in: one exact form per transaction, and daily limits that cover everything a
// device key can spend. These are admission rules, so blocks made before them must still load.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, type KeyPair } from '../src/core/crypto.ts';
import { Chain, type Block } from '../src/core/chain.ts';
import { buildTx, buildTxFor, txFormProblem, type Tx, type TxPayload } from '../src/core/tx.ts';
import { PARAMS } from '../src/core/params.ts';
import { BASE_HEADERS, pagePolicy } from '../src/node/page-security.ts';
import { DAY, Net } from './helpers.ts';

const COGI = 10 ** PARAMS.decimals;
const refused = (r: { ok: boolean; error?: string }, why: RegExp) => assert.ok(!r.ok && why.test(r.error!), JSON.stringify(r));

test('form: every kind of transaction a wallet builds is accepted', () => {
  const root = generateKeyPair();
  const small = generateKeyPair('ML-DSA-65');
  const h = 'ab'.repeat(32);
  const payloads: TxPayload[] = [
    { type: 'transfer', to: small.address, amount: 1, memo: 'hi' }, { type: 'commit', round: 1, commitment: h, agent: { client: 'c', model: 'm' } }, { type: 'commit', round: 1, commitment: h },
    { type: 'reveal', round: 1, answer: '4', salt: h }, { type: 'key_add', role: 'device', alg: small.alg, publicKey: small.publicKey, expiresAt: 1, dailyLimitUnits: 1, label: 'x' },
    { type: 'key_remove', key: small.address }, { type: 'set_referrer', referrer: small.address }, { type: 'name_claim', name: 'nora' }, { type: 'name_transfer', name: 'nora', to: small.address },
    { type: 'name_release', name: 'nora' }, { type: 'stake', amount: COGI, validator: small.address }, { type: 'unstake', amount: COGI }, { type: 'validator_register', moniker: 'abc', website: 'https://a.example' },
    { type: 'validator_exit' }, { type: 'heartbeat', height: 1, hash: h }, { type: 'team_join', team: 'abc' }, { type: 'team_leave' },
  ];
  for (const key of [root, small]) for (const p of payloads) for (const keyKnown of [false, true]) {
    const sent = JSON.parse(JSON.stringify(buildTxFor(root.address, key, 0, p, h, { keyKnown }))) as Tx;
    assert.equal(txFormProblem(sent), null, p.type);
  }
});

test('form: nobody can alter a signed transaction on its way in', () => {
  const net = new Net();
  const good = buildTx(net.faucet, 0, { type: 'transfer', to: net.v.address, amount: 5 }, net.chain.genesisHash);
  const change = (f: (t: any) => void) => { const t = structuredClone(good) as any; f(t); return net.chain.submitTx(t); };
  refused(change((t) => { t.junk = 'x'.repeat(50_000); }), /unknown field "junk"/);
  refused(change((t) => { t.signature = t.signature.toUpperCase(); }), /lowercase hex/);
  refused(change((t) => { t.signature += '00'; }), /right length/);
  refused(net.chain.submitTx(JSON.parse(JSON.stringify(good).replace('{', '{"__proto__":{"a":1},'))), /unknown field/);
  // Extra fields the sender signed are refused too: they would only fill the chain.
  refused(net.submit(net.faucet.address, net.faucet, { type: 'transfer', to: net.v.address, amount: 5, junk: 'x' } as never), /payload.junk/);
  refused(net.submit(net.faucet.address, net.faucet, { type: 'commit', round: 0, commitment: 'ab'.repeat(32), agent: { client: 'a', more: 'x' } } as never), /payload.agent.more/);
  assert.ok(net.chain.submitTx(good).ok);
});

/** An account with 5 correct answers (names unlocked) and a device key limited to `limit` COGITA a day. */
function withDevice(limit: number | undefined): { net: Net; user: KeyPair; device: KeyPair } {
  const net = new Net();
  const user = generateKeyPair();
  const device = generateKeyPair();
  net.fund(user.address, 5_000 * COGI);
  net.block();
  for (let i = 0; i < PARAMS.nameClaimMinSolves; i++) net.round([{ account: user.address, key: user }]);
  assert.ok(net.submit(user.address, user, { type: 'key_add', role: 'device', alg: device.alg, publicKey: device.publicKey, dailyLimitUnits: limit === undefined ? undefined : limit * COGI }).ok);
  net.block();
  return { net, user, device };
}

test('device limit: stakes, burned names and transfers share one daily limit', () => {
  const { net, user, device } = withDevice(20);
  const go = (p: TxPayload) => net.submit(user.address, device, p);
  refused(go({ type: 'stake', amount: 21 * COGI }), /daily limit/);
  assert.ok(go({ type: 'stake', amount: 12 * COGI }).ok);
  net.block();
  refused(go({ type: 'transfer', to: net.v.address, amount: 9 * COGI }), /daily limit/);
  assert.ok(go({ type: 'transfer', to: net.v.address, amount: 5 * COGI }).ok);
  net.block();
  refused(go({ type: 'stake', amount: 4 * COGI }), /daily limit/);
  refused(go({ type: 'name_claim', name: 'abc' }), /daily limit/); // short names burn the most
  assert.ok(go({ type: 'stake', amount: 3 * COGI }).ok);
  net.block();
  // Next day the limit starts again; the main key is never limited.
  assert.ok(net.submit(user.address, user, { type: 'stake', amount: 500 * COGI }).ok);
  net.block();
});

test('device limit: queued transactions cannot slip past it together', () => {
  const { net, user, device } = withDevice(10);
  for (let i = 0; i < 4; i++) net.submit(user.address, device, { type: 'stake', amount: 4 * COGI });
  net.block();
  net.block();
  const staked = net.chain.lockedUnits() / COGI;
  assert.equal(staked, 8);
});

test('device limit: a limited key cannot give away names; an unlimited one still can', () => {
  for (const limit of [1_000, undefined]) {
    const { net, user, device } = withDevice(limit);
    assert.ok(net.submit(user.address, user, { type: 'name_claim', name: 'my-long-name' }).ok);
    net.block();
    const r = net.submit(user.address, device, { type: 'name_transfer', name: 'my-long-name', to: net.v.address });
    if (limit) refused(r, /main key/);
    else assert.ok(r.ok);
  }
});

test('old blocks: the new admission rules never make an existing block invalid', () => {
  // A producer without the rules (an earlier version), and a current follower.
  const { net, user, device } = withDevice(1);
  const old = net.chain as unknown as { deviceLimitProblem: () => null; submitTx: Chain['submitTx']; addPending: (t: Tx, h: string) => void };
  old.deviceLimitProblem = () => null;
  const over = buildTxFor(user.address, device, net.chain.getAccount(user.address).pendingNonce, { type: 'stake', amount: 900 * COGI }, net.chain.genesisHash);
  (over as unknown as Record<string, unknown>).junk = 'added by someone else';
  old.addPending(over, 'x');
  const b: Block = net.block();
  assert.equal(b.txs.length, 1);
  const follower = new Chain(net.genesis);
  for (const x of net.chain.blocks) follower.applyBlock(structuredClone(x), Date.now() + DAY);
  assert.equal(follower.stateRoot(), net.chain.stateRoot());
});

test('pages: only the server\'s own scripts run, and no other site can frame them', () => {
  const html = '<script src="/a.js?v=1"></script><script>alert(1)</script><script type="application/ld+json">{}</script>';
  const p = pagePolicy(html);
  assert.match(p, /script-src 'self' 'sha256-[A-Za-z0-9+/=]{44}' 'sha256-[A-Za-z0-9+/=]{44}';/);
  assert.ok(p.includes("'sha256-bhHHL3z2vDgxUt0W3dWQOrprscmda2Y5pLsLg4GF+pI='"), 'hash of alert(1)');
  assert.ok(!/script-src[^;]*unsafe/.test(p));
  assert.match(p, /frame-ancestors 'none'/);
  assert.match(p, /connect-src 'self';/);
  assert.match(pagePolicy(html, { anyApi: true }), /connect-src 'self' https:/);
  assert.ok(!p.includes('cloudflareinsights'));
  assert.match(pagePolicy(html, { analytics: true }), /script-src[^;]* https:\/\/static\.cloudflareinsights\.com;/);
  assert.equal(BASE_HEADERS['x-frame-options'], 'DENY');
});
