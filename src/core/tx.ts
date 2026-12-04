// Transactions. Every transaction is signed with a post-quantum signature and
// carries its algorithm tag and public key, so verification needs no prior state.

import { PARAMS } from './params.ts';
import { canonicalJson, isAddress, isSigAlg, addressFromPublicKey, sha3Hex, sign, utf8ToBytes, verify, type KeyPair, type SigAlg } from './crypto.ts';

/** Self-reported identity of the AI doing the mining. Not verifiable; shown as such. */
export interface AgentInfo {
  client?: string; // MCP client name, e.g. "claude-ai", "cursor-vscode"
  model?: string; // what the model says it is, e.g. "claude-opus-5-5"
}

export type TxPayload =
  | { type: 'transfer'; to: string; amount: number; memo?: string }
  | { type: 'commit'; round: number; commitment: string; agent?: AgentInfo }
  | { type: 'reveal'; round: number; answer: string; salt: string };

export interface Tx {
  chainId: string;
  from: string;
  alg: SigAlg;
  publicKey: string;
  nonce: number;
  timestamp: number;
  payload: TxPayload;
  signature: string;
}

export type UnsignedTx = Omit<Tx, 'signature'>;

export function signingBytes(tx: UnsignedTx): Uint8Array {
  const { chainId, from, alg, publicKey, nonce, timestamp, payload } = tx;
  return utf8ToBytes(`COGITO_TX_V1|${canonicalJson({ chainId, from, alg, publicKey, nonce, timestamp, payload })}`);
}

export function txHash(tx: Tx): string {
  return sha3Hex(canonicalJson(tx));
}

export function buildTx(key: KeyPair, nonce: number, payload: TxPayload): Tx {
  const unsigned: UnsignedTx = {
    chainId: PARAMS.chainId,
    from: key.address,
    alg: key.alg,
    publicKey: key.publicKey,
    nonce,
    timestamp: Date.now(),
    payload,
  };
  return { ...unsigned, signature: sign(key.alg, key.secretKey, signingBytes(unsigned)) };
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

/** Stateless checks: shape, chain id, algorithm allowed, address matches key, signature valid. */
export function checkTxStateless(tx: Tx): string | null {
  if (!tx || typeof tx !== 'object') return 'malformed tx';
  if (tx.chainId !== PARAMS.chainId) return 'wrong chainId';
  if (!isSigAlg(tx.alg) || !PARAMS.allowedSignatureAlgs.includes(tx.alg)) return `signature algorithm not allowed: ${tx.alg}`;
  if (!isAddress(tx.from)) return 'bad from address';
  if (typeof tx.publicKey !== 'string' || addressFromPublicKey(tx.publicKey, tx.alg) !== tx.from) return 'public key does not match address';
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
      if (p.agent !== undefined) {
        if (typeof p.agent !== 'object' || p.agent === null) return 'bad agent';
        for (const k of ['client', 'model'] as const) {
          const v = p.agent[k];
          if (v !== undefined && (typeof v !== 'string' || v.length > 64)) return `bad agent.${k}`;
        }
      }
      break;
    case 'reveal':
      if (!Number.isSafeInteger(p.round) || p.round < 0) return 'bad round';
      if (typeof p.answer !== 'string' || p.answer.length > 200) return 'bad answer';
      if (typeof p.salt !== 'string' || !/^[0-9a-f]{64}$/.test(p.salt)) return 'bad salt';
      break;
    default:
      return 'unknown tx type';
  }
  if (!verify(tx.alg, tx.publicKey, signingBytes(tx), tx.signature)) return 'invalid signature';
  return null;
}
