// The miner history store (PARAMS.storage): the chain's history cut into erasure-coded pieces that miners keep, so a full
// copy always exists even if the validator and archive nodes are gone.
//
//   epoch       PARAMS.storage.epochBlocks blocks in a row. The first block after an epoch carries its `history` in the
//               header: the Merkle root over every slice of every piece, and the sizes needed to check a proof.
//   pieces      The epoch's blocks, each without its signatures (what every node has, see blockHistoryBytes), one after
//               another, split into dataPieces pieces and as many parity pieces: any half of them rebuilds the epoch.
//   who keeps   An address keeps a piece when a hash of (address, epoch, piece) falls in its holdPercent: about 1% of all
//               pieces, and every piece is kept by about 1% of the miners.
//   proof       Seeded by a recent block hash, the chain picks slicesPerProof slices from pieces the address keeps, each
//               pick depending on the data of the slice before, so they must be read one after another. The miner sends
//               the slices with their Merkle paths; a node checks them against the epoch roots in the headers.
import { bytesToHex, canonicalJson, hexToBytes, sha3Bytes, utf8ToBytes } from './crypto.ts';
import { decode, encodeParity } from './erasure.ts';
import { leafHash, merkleLevels, merklePath, merkleRoot, merkleVerify } from './merkle.ts';
import { PARAMS } from './params.ts';
import type { Block } from './chain.ts';
import type { Tx } from './tx.ts';

/** What a header says about the epoch before it. */
export interface EpochHistory {
  epoch: number;
  /** Hex Merkle root over every slice of every piece, pieces in order. */
  root: string;
  /** Bytes in each piece (a whole number of slices). */
  pieceBytes: number;
  /** Bytes of the epoch's blocks before padding. */
  dataBytes: number;
}

export interface StorageSlice {
  /** Hex, sliceBytes long. */
  data: string;
  /** Hex sibling hashes up to the epoch root. */
  path: string[];
}

const S = () => PARAMS.storage;
export const totalPieces = (): number => 2 * S().dataPieces;

/** Is the history store on for block `height`? */
export const storageOn = (height: number): boolean => height > S().fromHeight;

/** The epoch block `height` is in (from the first block above fromHeight), or -1. */
export const epochOf = (height: number): number => (storageOn(height) ? Math.floor((height - S().fromHeight - 1) / S().epochBlocks) : -1);

/** The epoch whose history block `height` must carry in its header, or null. */
export function epochCarriedBy(height: number): number | null {
  const e = epochOf(height);
  return e >= 1 && (height - S().fromHeight - 1) % S().epochBlocks === 0 ? e - 1 : null;
}

/** A block as the history keeps it: without its own signature, and each transaction's signature as "#" and its hash. */
export function blockHistoryBytes(block: Block, hashOf: (tx: Tx) => string): Uint8Array {
  const { signature: _sig, txs, ...rest } = block;
  return utf8ToBytes(canonicalJson({ ...rest, txs: txs.map((t) => ({ ...t, signature: `#${hashOf(t)}` })) }));
}

/** An epoch's blocks one after another, each as its length (4 bytes) and its bytes. */
export function epochData(blocks: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(blocks.reduce((n, b) => n + 4 + b.length, 0));
  let at = 0;
  for (const b of blocks) {
    new DataView(out.buffer).setUint32(at, b.length, true);
    out.set(b, at + 4);
    at += 4 + b.length;
  }
  return out;
}

const nextPow2 = (n: number) => 2 ** Math.ceil(Math.log2(Math.max(1, n)));

/**
 * The epoch's pieces: dataPieces data pieces, then as many parity pieces. A piece holds a power of two of slices, and there
 * are a power of two of pieces, so each piece is a whole subtree of the epoch tree: a miner with one piece and the pieces'
 * roots can make every path it needs (slicePath).
 */
export function epochPieces(data: Uint8Array): { pieces: Uint8Array[]; pieceBytes: number } {
  const k = S().dataPieces;
  const slice = S().sliceBytes;
  if (nextPow2(2 * k) !== 2 * k) throw new Error('PARAMS.storage.dataPieces must be a power of two');
  const pieceBytes = nextPow2(Math.ceil(data.length / (k * slice))) * slice;
  const padded = new Uint8Array(k * pieceBytes);
  padded.set(data);
  const dataPieces = Array.from({ length: k }, (_, i) => padded.subarray(i * pieceBytes, (i + 1) * pieceBytes));
  return { pieces: [...dataPieces, ...encodeParity(dataPieces)], pieceBytes };
}

const slicesOf = (pieceBytes: number) => pieceBytes / S().sliceBytes;

/** The Merkle tree over every slice of every piece. */
export function epochTree(pieces: Uint8Array[], pieceBytes: number): Uint8Array[][] {
  const slice = S().sliceBytes;
  const leaves: Uint8Array[] = [];
  for (const p of pieces) for (let s = 0; s < slicesOf(pieceBytes); s++) leaves.push(leafHash(p.subarray(s * slice, (s + 1) * slice)));
  return merkleLevels(leaves);
}

/** The Merkle root of one piece's slices. */
export function pieceRoot(piece: Uint8Array): Uint8Array {
  return merkleRoot(pieceLevels(piece));
}
function pieceLevels(piece: Uint8Array): Uint8Array[][] {
  const slice = S().sliceBytes;
  return merkleLevels(Array.from({ length: piece.length / slice }, (_, s) => leafHash(piece.subarray(s * slice, (s + 1) * slice))));
}

/** The epoch root from the pieces' roots (the same root as epochTree's). */
export const rootFromPieceRoots = (roots: Uint8Array[]): Uint8Array => merkleRoot(merkleLevels(roots));

/** The path of slice `slice` of piece `index` up to the epoch root, from that piece alone and every piece's root. */
export function slicePath(piece: Uint8Array, index: number, slice: number, roots: Uint8Array[]): Uint8Array[] {
  return [...merklePath(pieceLevels(piece), slice), ...merklePath(merkleLevels(roots), index)];
}

/** Every piece's root, from the epoch tree. */
export function pieceRootsOf(levels: Uint8Array[][], pieceBytes: number): Uint8Array[] {
  return levels[Math.log2(slicesOf(pieceBytes))];
}

/** Everything about an epoch from its blocks: what the header carries, the pieces and the tree. */
export function buildEpoch(epoch: number, blocks: Uint8Array[]): { history: EpochHistory; pieces: Uint8Array[]; levels: Uint8Array[][] } {
  const data = epochData(blocks);
  const { pieces, pieceBytes } = epochPieces(data);
  const levels = epochTree(pieces, pieceBytes);
  return { history: { epoch, root: bytesToHex(merkleRoot(levels)), pieceBytes, dataBytes: data.length }, pieces, levels };
}

/** The epoch's blocks again from any half of its pieces (undefined where one is missing). */
export function rebuildEpoch(pieces: (Uint8Array | undefined)[], history: EpochHistory): Uint8Array[] {
  const data = new Uint8Array(S().dataPieces * history.pieceBytes);
  decode(pieces, S().dataPieces).forEach((p, i) => data.set(p, i * history.pieceBytes));
  const blocks: Uint8Array[] = [];
  const view = new DataView(data.buffer);
  for (let at = 0; at < history.dataBytes; ) {
    const len = view.getUint32(at, true);
    blocks.push(data.slice(at + 4, at + 4 + len));
    at += 4 + len;
  }
  return blocks;
}

const u32 = (b: Uint8Array, at: number) => ((b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;

/**
 * Does `address` keep piece `piece` of `epoch`? It keeps each piece whose hash of (address, epoch, piece) falls below
 * `fraction` of all hashes: holdPercent by default, or keptFraction of its pledge. The same pieces stay kept while the
 * fraction only shrinks, so a growing history drops some old pieces and adds new ones, and moves nothing else.
 */
export function keepsPiece(address: string, epoch: number, piece: number, fraction = S().holdPercent / 100): boolean {
  return u32(sha3Bytes(`COGITA_STORE_V1|${address}|${epoch}|${piece}`), 0) < 2 ** 32 * Math.min(1, fraction);
}

/** The pieces `address` keeps of `epoch`. */
export const piecesKept = (address: string, epoch: number, fraction?: number): number[] => Array.from({ length: totalPieces() }, (_, p) => p).filter((p) => keepsPiece(address, epoch, p, fraction));

/** Bytes of every piece of `epochs`, parity included: what the whole stored history takes. */
export const historyBytes = (epochs: EpochHistory[]): number => epochs.reduce((n, e) => n + totalPieces() * e.pieceBytes, 0);

/**
 * The share of the history a pledge of `pledgeBytes` keeps: fillPercent of the pledge (70%), so the rest (30%) is room for
 * the history to grow before pieces move. While the whole history is smaller than that, the account keeps all of it: the
 * history is then held as many times over as the pledges allow.
 */
export function keptFraction(pledgeBytes: number, epochs: EpochHistory[]): number {
  const total = historyBytes(epochs);
  return total ? Math.min(1, (pledgeBytes * S().pledge.fillPercent) / 100 / total) : 1;
}

/** Why a pledge is not allowed, or null. */
export function pledgeProblem(bytes: unknown): string | null {
  const P = S().pledge;
  return Number.isSafeInteger(bytes) && (bytes as number) >= P.minBytes && (bytes as number) <= P.maxBytes ? null : `a storage pledge is ${P.minBytes / 1e6} MB to ${P.maxBytes / 1e9} GB, in bytes`;
}

export interface SlicePick {
  epoch: number;
  piece: number;
  slice: number;
}

/** Attempts per slice before the chain decides the address keeps nothing it can be asked for. */
const MAX_ATTEMPTS = 5_000;

/**
 * The slices `address` must show for the challenge of the block with hash `seed`, among `epochs` (the epochs whose roots are
 * known, oldest first). Each pick depends on the data of the slice before: `dataOf` gives it (the miner reads its pieces,
 * a node takes the slices sent). Null if the address keeps nothing that could be picked.
 */
export function pickSlices(seed: string, address: string, epochs: EpochHistory[], dataOf: (pick: SlicePick, j: number) => Uint8Array | null, fraction?: number): SlicePick[] | null {
  if (!epochs.length) return null;
  const picks: SlicePick[] = [];
  let prev = seed;
  for (let j = 0; j < S().slicesPerProof; j++) {
    let pick: SlicePick | null = null;
    for (let attempt = 0; attempt < MAX_ATTEMPTS && !pick; attempt++) {
      const x = sha3Bytes(`COGITA_CHALLENGE_V1|${prev}|${address}|${j}|${attempt}`);
      const h = epochs[u32(x, 0) % epochs.length];
      const piece = u32(x, 4) % totalPieces();
      if (keepsPiece(address, h.epoch, piece, fraction)) pick = { epoch: h.epoch, piece, slice: u32(x, 8) % slicesOf(h.pieceBytes) };
    }
    if (!pick) return null;
    const data = dataOf(pick, j);
    if (!data) return null;
    picks.push(pick);
    prev = bytesToHex(sha3Bytes(new Uint8Array([...hexToBytes(prev), ...data])));
  }
  return picks;
}

/**
 * The proof a miner sends, from the pieces it keeps: `piece(epoch, piece)` gives a kept piece, or null, and
 * `rootsOf(epoch)` every piece's root of that epoch (the node serves them; check them with rootFromPieceRoots).
 */
export function makeStorageProof(seed: string, address: string, epochs: EpochHistory[], piece: (epoch: number, piece: number) => Uint8Array | null, rootsOf: (epoch: number) => Uint8Array[] | null, fraction?: number): StorageSlice[] | null {
  const out: StorageSlice[] = [];
  const picks = pickSlices(seed, address, epochs, (pick) => {
    const p = piece(pick.epoch, pick.piece);
    const roots = rootsOf(pick.epoch);
    if (!p || !roots) return null;
    const data = p.subarray(pick.slice * S().sliceBytes, (pick.slice + 1) * S().sliceBytes);
    out.push({ data: bytesToHex(data), path: slicePath(p, pick.piece, pick.slice, roots).map(bytesToHex) });
    return data;
  }, fraction);
  return picks ? out : null;
}

/** Why this storage proof does not hold, or null. `epochs`: every epoch whose root is known, oldest first. */
export function storageProofProblem(seed: string, address: string, epochs: EpochHistory[], slices: StorageSlice[], fraction?: number): string | null {
  if (!Array.isArray(slices) || slices.length !== S().slicesPerProof) return `a storage proof has ${S().slicesPerProof} slices`;
  let problem: string | null = null;
  const picks = pickSlices(seed, address, epochs, (pick, j) => {
    const s = slices[j];
    const h = epochs.find((e) => e.epoch === pick.epoch)!;
    const data = hexToBytes(s.data);
    const count = totalPieces() * slicesOf(h.pieceBytes);
    const index = pick.piece * slicesOf(h.pieceBytes) + pick.slice;
    if (data.length !== S().sliceBytes || !merkleVerify(hexToBytes(h.root), leafHash(data), index, count, s.path.map(hexToBytes))) {
      problem = `slice ${j + 1} is not slice ${pick.slice} of piece ${pick.piece} of epoch ${pick.epoch}`;
      return null;
    }
    return data;
  }, fraction);
  if (problem) return problem;
  return picks ? null : 'this address keeps no pieces of the history yet';
}
