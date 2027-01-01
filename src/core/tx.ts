// Transactions. Every transaction is signed with a post-quantum signature and
// carries its algorithm tag and public key, so verification needs no prior state.

import { PARAMS } from './params.ts';
import { isDigest } from './private.ts';
import { canonicalJson, isAddress, isKeyAddress, isSigAlg, PUBLIC_KEY_BYTES, SIG_BYTES, addressFromPublicKey, sha3Hex, sign, utf8ToBytes, verify, type KeyPair, type SigAlg } from './crypto.ts';

/** Self-reported identity of the AI doing the mining. Not verifiable; shown as such. */
export interface AgentInfo {
  client?: string; // MCP client name, e.g. "claude-ai", "cursor-vscode"
  model?: string; // what the model says it is, e.g. "claude-opus-5-5"
}

export interface NextCommit { commitment: string; agent?: AgentInfo }

export type TxPayload =
  | { type: 'transfer'; to: string; amount: number; memo?: string }
  | { type: 'commit'; round: number; commitment: string; agent?: AgentInfo }
  /** `next` (from PARAMS.upgrade.fromHeight): also seals an answer for the round after `round`, so mining needs one transaction a round. */
  | { type: 'reveal'; round: number; answer: string; salt: string; next?: NextCommit }
  /** Root key only: authorise a device key (sending, with optional daily limit) or a mining key (answers only). */
  | { type: 'key_add'; role: 'device' | 'mining'; alg: SigAlg; publicKey: string; expiresAt?: number; dailyLimitUnits?: number; label?: string }
  /** Root key, or a key removing itself. */
  | { type: 'key_remove'; key: string }
  /** Once per account, before its first correct solve. */
  | { type: 'set_referrer'; referrer: string }
  /** Claim a Cogita name (burns COGITA by length). Root or device key. */
  | { type: 'name_claim'; name: string }
  | { type: 'name_transfer'; name: string; to: string }
  | { type: 'name_release'; name: string }
  /** Lock COGITA. With `validator`, a delegation to that validator; without, personal staking. Root or device key. */
  | { type: 'stake'; amount: number; validator?: string }
  /** Start unlocking staked COGITA: it returns to the balance after PARAMS.unbondingMs. Root or device key. */
  | { type: 'unstake'; amount: number; validator?: string }
  /** Become a testnet validator: locks PARAMS.validatorBondUnits as the bond. Root key only. */
  | { type: 'validator_register'; moniker: string; website?: string }
  /** Stop validating: the bond starts unbonding. Root key only. */
  | { type: 'validator_exit' }
  /** The validator's node is online and synced: names a recent block. Any key of the validator account (its node uses a mining key). */
  | { type: 'heartbeat'; height: number; hash: string }
  /** Join a team (created on first join). One team at a time. Root or device key. */
  | { type: 'team_join'; team: string }
  | { type: 'team_leave' }
  /** Proof of keeping history pieces (PARAMS.storage): the slices that block `height`'s challenge picks. Any key of the account. */
  | { type: 'storage_proof'; height: number; slices: { data: string; path: string[] }[]; pledge?: number }
  /** Put a pool's fixed amount into the pool, behind a commitment (PARAMS.privacy). `note`: the note sealed for a viewing key. Root key only. */
  | { type: 'private_deposit'; pool: number; commitment: string; note?: string }
  /** Take a pool's amount out to `to`, with a proof that it owns some deposit in the tree with `root`. Any key of any account. */
  | { type: 'private_withdraw'; pool: number; root: string; nullifier: string; to: string; proof: string };

export interface Tx {
  chainId: string;
  /** Hash of the genesis block this tx was signed for. Binds the signature to one chain, so a tx
   *  can't be replayed on another chain or on the testnet after a reset (when nonces restart at 0). */
  genesis: string;
  /** The account. Signed either by its root key (whose address IS the account) or by a key registered to it. */
  from: string;
  alg: SigAlg;
  /** The signing key's public key. Needed only the first time a key signs: after that the chain
   *  already knows it (root keys are remembered after their first transaction; device and mining keys
   *  are stored when registered), so the tx names the key with `signer` instead and saves 2.6 KB. */
  publicKey?: string;
  /** Address of the signing key when `publicKey` is left out. Omitted as well = the account's root key. */
  signer?: string;
  nonce: number;
  timestamp: number;
  payload: TxPayload;
  signature: string;
}

export type UnsignedTx = Omit<Tx, 'signature'>;

export function signingBytes(tx: UnsignedTx): Uint8Array {
  const { chainId, genesis, from, alg, publicKey, signer, nonce, timestamp, payload } = tx;
  return utf8ToBytes(`COGITO_TX_V2|${canonicalJson({ chainId, genesis, from, alg, publicKey, signer, nonce, timestamp, payload })}`);
}

export function txHash(tx: Tx): string {
  // A signature folded into its block's Dovetail proof leaves the transaction's own hash behind.
  if (typeof tx.signature === 'string' && SIGNATURE_AGGREGATED.test(tx.signature)) return tx.signature.slice(1);
  return sha3Hex(canonicalJson(tx));
}

const feeBytesCache = new WeakMap<Tx, number>();
/** The bytes a transaction is charged for (PARAMS.fees): all of it but its signature, which has a fixed size or is in a proof. */
export function txFeeBytes(tx: Tx): number {
  let n = feeBytesCache.get(tx);
  if (n === undefined) {
    const { signature: _, ...rest } = tx;
    feeBytesCache.set(tx, (n = utf8ToBytes(canonicalJson(rest)).length));
  }
  return n;
}

/** The fee for `tx` in units, once PARAMS.fees applies. Wallets add it to what they send. */
export const txFeeUnits = (tx: Tx): number => txFeeBytes(tx) * PARAMS.fees.unitsPerByte;

/** Everything in a transaction but its signature. From PARAMS.dovetail.fromHeight, txRoot covers each one with this. */
export function txBodyId(tx: Tx): string {
  const { signature: _, ...rest } = tx;
  return sha3Hex(`COGITO_TXBODY_V1|${canonicalJson(rest)}`);
}

/** A mining answer, sealed or opened. */
export const isAnswer = (tx: Tx): boolean => tx.payload?.type === 'commit' || tx.payload?.type === 'reveal';

/** Names an answer without its signature, so the answer can still be checked against its block when that is gone. */
export function answerId(tx: Tx): string {
  const { signature: _, ...rest } = tx;
  return sha3Hex(`COGITO_ANSWER_V1|${canonicalJson(rest)}`);
}

/** What takes the place of a deleted or archived signature: "#" and the hash of the transaction it belonged to. */
export const SIGNATURE_GONE = /^#[0-9a-f]{64}$/;

/** What takes the place of a signature folded into its block's Dovetail proof (PARAMS.dovetail): "@" and the transaction's hash.
 *  Never valid in the mempool (txFormProblem wants a real signature), only in a block that carries the proof. */
export const SIGNATURE_AGGREGATED = /^@[0-9a-f]{64}$/;

export function buildTx(key: KeyPair, nonce: number, payload: TxPayload, genesis: string, opts: { keyKnown?: boolean } = {}): Tx {
  const unsigned: UnsignedTx = {
    chainId: PARAMS.chainId,
    genesis,
    from: key.address,
    alg: key.alg,
    publicKey: opts.keyKnown ? undefined : key.publicKey,
    nonce,
    timestamp: Date.now(),
    payload,
  };
  return { ...unsigned, signature: sign(key.alg, key.secretKey, signingBytes(unsigned)) };
}

/** Cogita names: 3–20 of a-z, 0-9 and single hyphens inside; shown as name.cog. */
export function normalizeName(input: string): string {
  return String(input).trim().toLowerCase().replace(/\.cog$/, '');
}

export function nameProblem(name: unknown): string | null {
  if (typeof name !== 'string') return 'not a string';
  if (name !== normalizeName(name)) return 'use lowercase, without ".cog"';
  if (name.length < PARAMS.nameMinLength || name.length > PARAMS.nameMaxLength) return `must be ${PARAMS.nameMinLength}–${PARAMS.nameMaxLength} characters`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(name)) return 'only a–z, 0–9 and single hyphens between them';
  if (/^cog(87|65)/.test(name)) return 'cannot look like an address';
  return null;
}

export function namePriceUnits(name: string): number {
  return PARAMS.namePriceUnits[String(name.length)] ?? PARAMS.namePriceUnits.default;
}

/** Normalise an answer so "1,024." and " 1024" compare equal. */
export function normalizeAnswer(answer: string): string {
  return String(answer)
    .toLowerCase()
    .trim()
    .replace(/^answer\s*[:=]\s*/, '')
    .replace(/[.!]+$/, '')
    .replace(/(\d),(\d)/g, '$1$2')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Binds an answer to one address and one round, so a revealed answer can't be replayed by someone else. */
export function makeCommitment(round: number, answer: string, address: string, salt: string): string {
  return sha3Hex(`COGITO_COMMIT_V1|${round}|${normalizeAnswer(answer)}|${address}|${salt}`);
}

function agentProblem(agent: unknown): string | null {
  if (agent === undefined) return null;
  if (typeof agent !== 'object' || agent === null) return 'bad agent';
  for (const k of ['client', 'model'] as const) {
    const v = (agent as AgentInfo)[k];
    if (v !== undefined && (typeof v !== 'string' || v.length > 64)) return `bad agent.${k}`;
  }
  return null;
}

/** Checks a reveal's `next`. Apart from checkTxStateless, because blocks before the upgrade ignore the field. */
export function nextCommitProblem(next: unknown): string | null {
  if (typeof next !== 'object' || next === null) return 'bad next';
  const n = next as NextCommit;
  if (typeof n.commitment !== 'string' || !/^[0-9a-f]{64}$/.test(n.commitment)) return 'bad next.commitment';
  return agentProblem(n.agent);
}

/** Stateless checks: shape, chain id, algorithm allowed, address matches key, signature valid. */
/** Stateless checks. `verifySignature: false` checks shape only (callers then verify once, after the cheap checks). */
export function checkTxStateless(tx: Tx, opts: { verifySignature?: boolean } = {}): string | null {
  if (!tx || typeof tx !== 'object') return 'malformed tx';
  if (tx.chainId !== PARAMS.chainId) return 'wrong chainId';
  if (typeof tx.genesis !== 'string' || !/^[0-9a-f]{64}$/.test(tx.genesis)) return 'missing or bad genesis hash (update your wallet)';
  if (tx.alg === 'FALCON-1024') {
    // Only a registered mining key can use it (key_add), never an account's own key.
    if (tx.publicKey !== undefined || tx.signer === undefined) return 'a Falcon key can only sign as a registered mining key';
  } else if (!isSigAlg(tx.alg) || !PARAMS.allowedSignatureAlgs.includes(tx.alg)) return `signature algorithm not allowed: ${tx.alg}`;
  if (!isAddress(tx.from)) return 'bad from address';
  if (tx.publicKey !== undefined) {
    if (typeof tx.publicKey !== 'string' || !/^[0-9a-f]+$/.test(tx.publicKey)) return 'bad public key';
    if (tx.signer !== undefined) return 'give either publicKey or signer, not both';
  } else if (tx.signer !== undefined && !isKeyAddress(tx.signer)) return 'bad signer address';
  if (!Number.isSafeInteger(tx.nonce) || tx.nonce < 0) return 'bad nonce';
  if (!Number.isSafeInteger(tx.timestamp)) return 'bad timestamp';
  const p = tx.payload;
  if (!p || typeof p !== 'object') return 'missing payload';
  switch (p.type) {
    case 'transfer':
      if (!isAddress(p.to)) return 'bad recipient';
      if (!Number.isSafeInteger(p.amount) || p.amount <= 0) return 'bad amount';
      if (p.memo !== undefined && (typeof p.memo !== 'string' || p.memo.length > 140)) return 'memo too long';
      break;
    case 'commit':
      if (!Number.isSafeInteger(p.round) || p.round < 0) return 'bad round';
      if (typeof p.commitment !== 'string' || !/^[0-9a-f]{64}$/.test(p.commitment)) return 'bad commitment';
      if (agentProblem(p.agent)) return agentProblem(p.agent);
      break;
    case 'reveal':
      if (!Number.isSafeInteger(p.round) || p.round < 0) return 'bad round';
      if (typeof p.answer !== 'string' || p.answer.length > 200) return 'bad answer';
      if (typeof p.salt !== 'string' || !/^[0-9a-f]{64}$/.test(p.salt)) return 'bad salt';
      break;
    case 'key_add':
      if (p.role !== 'device' && p.role !== 'mining') return 'bad key role';
      if (p.alg === 'FALCON-1024') {
        if (p.role !== 'mining') return 'a Falcon key can only be a mining key';
      } else if (!isSigAlg(p.alg) || !PARAMS.allowedSignatureAlgs.includes(p.alg)) return 'key algorithm not allowed';
      if (typeof p.publicKey !== 'string' || !/^[0-9a-f]+$/.test(p.publicKey)) return 'bad key public key';
      if (p.expiresAt !== undefined && !Number.isSafeInteger(p.expiresAt)) return 'bad expiresAt';
      if (p.dailyLimitUnits !== undefined && (!Number.isSafeInteger(p.dailyLimitUnits) || p.dailyLimitUnits < 0)) return 'bad dailyLimitUnits';
      if (p.label !== undefined && (typeof p.label !== 'string' || p.label.length > 40)) return 'label too long';
      break;
    case 'key_remove':
      if (!isKeyAddress(p.key)) return 'bad key address';
      break;
    case 'set_referrer':
      if (!isAddress(p.referrer)) return 'bad referrer address';
      if (p.referrer === tx.from) return 'cannot refer yourself';
      break;
    case 'name_claim':
    case 'name_release':
      if (nameProblem(p.name)) return `bad name: ${nameProblem(p.name)}`;
      break;
    case 'name_transfer':
      if (nameProblem(p.name)) return `bad name: ${nameProblem(p.name)}`;
      if (!isAddress(p.to)) return 'bad recipient';
      break;
    case 'stake':
    case 'unstake':
      if (!Number.isSafeInteger(p.amount) || p.amount < PARAMS.minStakeUnits) return `amount must be at least ${PARAMS.minStakeUnits / 10 ** PARAMS.decimals} ${PARAMS.ticker}`;
      if (p.validator !== undefined && !isAddress(p.validator)) return 'bad validator address';
      break;
    case 'validator_register':
      if (typeof p.moniker !== 'string' || p.moniker.trim() !== p.moniker || p.moniker.length < 3 || p.moniker.length > PARAMS.validatorMonikerMax || !/^[\p{L}\p{N} ._-]+$/u.test(p.moniker)) return `moniker must be 3–${PARAMS.validatorMonikerMax} letters, digits, spaces, dots, dashes or underscores`;
      if (p.website !== undefined && (typeof p.website !== 'string' || p.website.length > 100 || !/^https:\/\/[^\s<>"']+$/.test(p.website))) return 'website must be an https:// address up to 100 characters';
      break;
    case 'validator_exit':
    case 'team_leave':
      break;
    case 'heartbeat':
      if (!Number.isSafeInteger(p.height) || p.height < 1) return 'bad heartbeat height';
      if (typeof p.hash !== 'string' || !/^[0-9a-f]{64}$/.test(p.hash)) return 'bad heartbeat hash';
      break;
    case 'team_join':
      if (nameProblem(p.team)) return `bad team name: ${nameProblem(p.team)}`;
      break;
    case 'private_deposit':
      if (!Number.isSafeInteger(p.pool) || p.pool < 0 || p.pool >= PARAMS.privacy.poolUnits.length) return 'no such pool';
      if (!isDigest(p.commitment)) return 'bad commitment';
      if (p.note !== undefined && (typeof p.note !== 'string' || p.note.length > 2 * PARAMS.privacy.maxNoteBytes || !/^([0-9a-f]{2})+$/.test(p.note))) return 'bad note';
      break;
    case 'private_withdraw':
      if (!Number.isSafeInteger(p.pool) || p.pool < 0 || p.pool >= PARAMS.privacy.poolUnits.length) return 'no such pool';
      if (!isDigest(p.root)) return 'bad root';
      if (!isDigest(p.nullifier)) return 'bad nullifier';
      if (!isAddress(p.to)) return 'bad recipient';
      if (typeof p.proof !== 'string' || p.proof.length > 2 * PARAMS.privacy.maxProofBytes || !/^([0-9a-f]{2})+$/.test(p.proof)) return 'bad proof';
      break;
    case 'storage_proof':
      if (!Number.isSafeInteger(p.height) || p.height < 1) return 'bad challenge height';
      if (p.pledge !== undefined && (!Number.isSafeInteger(p.pledge) || p.pledge < 1)) return 'bad pledge';
      if (!Array.isArray(p.slices) || p.slices.length !== PARAMS.storage.slicesPerProof) return `a storage proof has ${PARAMS.storage.slicesPerProof} slices`;
      for (const s of p.slices) {
        if (!s || typeof s !== 'object' || typeof s.data !== 'string' || s.data.length !== 2 * PARAMS.storage.sliceBytes || !/^[0-9a-f]+$/.test(s.data)) return 'bad slice data';
        if (!Array.isArray(s.path) || s.path.length > 64 || s.path.some((h) => typeof h !== 'string' || !/^[0-9a-f]{64}$/.test(h))) return 'bad slice path';
      }
      break;
    default:
      return 'unknown tx type';
  }
  // Without a public key the signature is checked against the key stored on-chain (Chain.checkSignature).
  if (opts.verifySignature !== false && tx.publicKey !== undefined && !verifyTxSignature(tx, tx.publicKey)) return 'invalid signature';
  return null;
}

const TX_FIELDS = ['chainId', 'genesis', 'from', 'alg', 'publicKey', 'signer', 'nonce', 'timestamp', 'payload', 'signature'];
const PAYLOAD_FIELDS: Record<TxPayload['type'], string[]> = {
  transfer: ['to', 'amount', 'memo'],
  commit: ['round', 'commitment', 'agent'],
  reveal: ['round', 'answer', 'salt', 'next'],
  key_add: ['role', 'alg', 'publicKey', 'expiresAt', 'dailyLimitUnits', 'label'],
  key_remove: ['key'],
  set_referrer: ['referrer'],
  name_claim: ['name'],
  name_transfer: ['name', 'to'],
  name_release: ['name'],
  stake: ['amount', 'validator'],
  unstake: ['amount', 'validator'],
  validator_register: ['moniker', 'website'],
  validator_exit: [],
  heartbeat: ['height', 'hash'],
  team_join: ['team'],
  team_leave: [],
  storage_proof: ['height', 'slices', 'pledge'],
  private_deposit: ['pool', 'commitment', 'note'],
  private_withdraw: ['pool', 'root', 'nullifier', 'to', 'proof'],
};
const isHex = (v: unknown, length: number) => typeof v === 'string' && v.length === length && /^[0-9a-f]+$/.test(v);

/**
 * Is this transaction written in the one exact form a wallet produces? Its hash covers everything in it,
 * but the signature covers only the known fields, so anything extra or spelled differently could be
 * changed by someone who did not sign it.
 *
 * Admission policy, not a block rule: blocks from before this check may hold other forms and must still
 * load. Call after checkTxStateless, which checks the values.
 */
export function txFormProblem(tx: Tx): string | null {
  for (const k of Object.keys(tx)) if (!TX_FIELDS.includes(k)) return `unknown field "${k.slice(0, 40)}"`;
  const p = tx.payload;
  for (const k of Object.keys(p)) if (k !== 'type' && !PAYLOAD_FIELDS[p.type].includes(k)) return `unknown field "payload.${k.slice(0, 40)}"`;
  if (p.type === 'reveal' && p.next !== undefined) {
    const problem = nextCommitProblem(p.next);
    if (problem) return problem;
    for (const k of Object.keys(p.next)) if (k !== 'commitment' && k !== 'agent') return `unknown field "payload.next.${k.slice(0, 40)}"`;
  }
  if (p.type === 'storage_proof') for (const s of p.slices) for (const k of Object.keys(s)) if (k !== 'data' && k !== 'path') return `unknown field "payload.slices.${k.slice(0, 40)}"`;
  const agent = p.type === 'commit' ? p.agent : p.type === 'reveal' ? p.next?.agent : undefined;
  if (agent) for (const k of Object.keys(agent)) if (k !== 'client' && k !== 'model') return `unknown field "payload.agent.${k.slice(0, 40)}"`;
  if (!isHex(tx.signature, 2 * SIG_BYTES[tx.alg])) return 'the signature must be lowercase hex of the right length';
  if (tx.publicKey !== undefined && !isHex(tx.publicKey, 2 * PUBLIC_KEY_BYTES[tx.alg])) return 'the public key must be lowercase hex of the right length';
  if (p.type === 'key_add' && !isHex(p.publicKey, 2 * PUBLIC_KEY_BYTES[p.alg])) return 'the new key must be lowercase hex of the right length';
  return null;
}

export function verifyTxSignature(tx: Tx, publicKey: string): boolean {
  return typeof tx.signature === 'string' && verify(tx.alg, publicKey, signingBytes(tx), tx.signature);
}

/** Address of the key that signed this tx (equals tx.from when the root key signed). */
export function signerAddress(tx: Tx): string {
  return tx.publicKey !== undefined ? addressFromPublicKey(tx.publicKey, tx.alg) : (tx.signer ?? tx.from);
}

/** Build a tx for `account` signed by any key (root, device or mining). */
export function buildTxFor(account: string, key: KeyPair, nonce: number, payload: TxPayload, genesis: string, opts: { keyKnown?: boolean } = {}): Tx {
  // When the chain already knows this key, name it instead of attaching its 2.6 KB public key.
  const keyRef = opts.keyKnown ? { signer: key.address === account ? undefined : key.address } : { publicKey: key.publicKey };
  const unsigned: UnsignedTx = { chainId: PARAMS.chainId, genesis, from: account, alg: key.alg, ...keyRef, nonce, timestamp: Date.now(), payload };
  return { ...unsigned, signature: sign(key.alg, key.secretKey, signingBytes(unsigned)) };
}
