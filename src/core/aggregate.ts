// Dovetail signature aggregation (PARAMS.dovetail): many ML-DSA-87 signatures of one block in one proof.
//
// The proof shows that, for each (public key, message) in order, a valid FIPS 204 ML-DSA-87 signature exists. The
// message is the transaction's signingBytes, so the proof says exactly what the signatures said. Dovetail itself is a
// Rust program (native/dovetail) that only Node programs can run: a node plugs it in with setAggregator, the way
// native-mldsa.ts plugs in OpenSSL. Without one a node makes blocks as before, and refuses blocks that carry a proof.
//
// Dovetail proves only these exact counts: powers of two from 256 to 65,536. A block with fewer signatures repeats its
// first record up to the next count; validator and nodes pad the same way, so it is part of the rule.

export const MLDSA87_PUBLIC_KEY_BYTES = 2592;
export const MLDSA87_SIGNATURE_BYTES = 4627;
export const MIN_RECORDS = 256;
export const MAX_RECORDS = 65_536;
/** Dovetail's limit on all messages of one proof together (MAX_TOTAL_MESSAGE_BYTES). */
export const MAX_TOTAL_MESSAGE_BYTES = 1 << 24;

export interface AggregateRecord {
  publicKey: Uint8Array;
  message: Uint8Array;
}

export interface Aggregator {
  name: string;
  /** The Dovetail git commit it was built from, if it can tell. */
  revision?: string;
  /** One proof for these signatures (record i signed by signatures[i]), or null if it cannot be made. */
  prove(records: AggregateRecord[], signatures: Uint8Array[]): Uint8Array | null;
  /** Is `proof` valid for exactly these records? */
  verify(records: AggregateRecord[], proof: Uint8Array): boolean;
}

/** One per Dovetail version (PARAMS.dovetail.versions): a node keeps every one, so old blocks still check. */
const aggregators = new Map<number, Aggregator>();

export function setAggregator(a: Aggregator | null, version = 1): void {
  if (a) aggregators.set(version, a);
  else aggregators.delete(version);
}
export function getAggregator(version: number | null = 1): Aggregator | null {
  return version === null ? null : aggregators.get(version) ?? null;
}

/** The count Dovetail proves for `n` records. */
export function paddedCount(n: number): number {
  let count = MIN_RECORDS;
  while (count < n) count *= 2;
  return count;
}

/** The records as Dovetail sees them: the first one repeated up to the next count it proves. */
export function padded<T>(items: T[]): T[] {
  if (!items.length || items.length > MAX_RECORDS) throw new Error(`a proof covers 1 to ${MAX_RECORDS} signatures`);
  const out = items.slice();
  while (out.length < paddedCount(items.length)) out.push(items[0]);
  return out;
}

/** Bytes of all messages once padded: Dovetail refuses more than MAX_TOTAL_MESSAGE_BYTES. */
export function paddedMessageBytes(lengths: number[]): number {
  if (!lengths.length) return 0;
  return lengths.reduce((a, b) => a + b, 0) + (paddedCount(lengths.length) - lengths.length) * lengths[0];
}
