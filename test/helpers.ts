import assert from 'node:assert/strict';
import { generateKeyPair, randomHex, type KeyPair } from '../src/core/crypto.ts';
import { newMnemonic, mnemonicToEntropyHex, deriveKey } from '../src/core/keys.ts';
import { buildTx, buildTxFor, makeCommitment, type TxPayload } from '../src/core/tx.ts';
import { Chain, type Genesis } from '../src/core/chain.ts';
import { generatePuzzleWithAnswer } from '../src/core/puzzle.ts';
import { PARAMS } from '../src/core/params.ts';

export const DAY = 86_400_000;

export class Net {
  chain: Chain;
  v = generateKeyPair();
  faucet = generateKeyPair();
  genesis: Genesis;
  t: number;
  constructor() {
    // Start near the real clock: the mempool checks transactions against Date.now(), so a fixed
    // past date made day-based checks (device daily limits) flip once the real date moved on.
    // Starting at the top of the current UTC hour keeps simulated block days equal to "today".
    this.t = Math.floor(Date.now() / 3_600_000) * 3_600_000;
    this.genesis = { chainId: PARAMS.chainId, timestamp: this.t, message: 't', validators: [{ address: this.v.address, alg: this.v.alg, publicKey: this.v.publicKey }], allocations: [{ address: this.faucet.address, units: 10 ** 12 }] };
    this.chain = new Chain(this.genesis);
  }
  block() {
    this.t += 10_000;
    return this.chain.produceBlock(this.v, this.t);
  }
  submit(account: string, key: KeyPair, payload: TxPayload) {
    const tx = buildTxFor(account, key, this.chain.getAccount(account).pendingNonce, payload, this.chain.genesisHash);
    return this.chain.submitTx(tx);
  }
  fund(to: string, units = 1_000_000_000) {
    const r = this.chain.submitTx(buildTx(this.faucet, this.chain.getAccount(this.faucet.address).pendingNonce, { type: 'transfer', to, amount: units }, this.chain.genesisHash));
    assert.ok(r.ok, JSON.stringify(r));
  }
  /** Close blocks until the next commit window opens at the start. */
  toRoundStart() {
    while ((this.chain.height) % PARAMS.roundBlocks !== 0) this.block();
  }
  /** One full round: `solvers` answer correctly, `wrong` answer incorrectly. Returns points per solver. */
  round(solvers: { account: string; key: KeyPair }[], wrong: { account: string; key: KeyPair }[] = []) {
    // Points and badges need a 1 COGITA stake at commit time: fund anyone below it (the faucet tx is
    // ahead of the commit in the mempool, so it lands first in the same block).
    for (const s of [...solvers, ...wrong]) if (this.chain.getAccount(s.account).balance < PARAMS.minMiningStakeUnits) this.fund(s.account);
    this.toRoundStart();
    const round = Chain.commitRound(this.chain.height + 1);
    const answer = generatePuzzleWithAnswer(this.chain.puzzleSeed(round)!, round).plainAnswer;
    const salts = new Map<string, string>();
    for (const s of [...solvers, ...wrong]) {
      const salt = randomHex();
      salts.set(s.account, salt);
      const a = solvers.includes(s) ? answer : 'definitely-wrong';
      assert.ok(this.submit(s.account, s.key, { type: 'commit', round, commitment: makeCommitment(round, a, s.account, salt) }).ok);
    }
    for (let i = 0; i < PARAMS.roundBlocks; i++) this.block();
    for (const s of [...solvers, ...wrong]) {
      const a = solvers.includes(s) ? answer : 'definitely-wrong';
      assert.ok(this.submit(s.account, s.key, { type: 'reveal', round, answer: a, salt: salts.get(s.account)! }).ok);
    }
    for (let i = 0; i < PARAMS.roundBlocks; i++) this.block();
    return this.chain.rounds.get(round)!;
  }
}

export function newAccount() {
  const e = mnemonicToEntropyHex(newMnemonic());
  return { root: deriveKey(e, 'root'), mining: deriveKey(e, 'mining'), device: deriveKey(e, 'device') };
}

