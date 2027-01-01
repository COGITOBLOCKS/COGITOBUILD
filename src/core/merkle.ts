// A binary Merkle tree of SHA3-256 hashes, for the miner history store (history.ts).
//
// Leaves and inner nodes are hashed with different prefixes, so a leaf can never pass for an inner node. A level with an
// odd count carries its last node up unchanged. The index of a leaf fixes its path, so a proof also proves the position.
import { sha3Bytes } from './crypto.ts';

const LEAF = 0x00;
const NODE = 0x01;

export function leafHash(data: Uint8Array): Uint8Array {
  const b = new Uint8Array(data.length + 1);
  b[0] = LEAF;
  b.set(data, 1);
  return sha3Bytes(b);
}

function nodeHash(a: Uint8Array, b: Uint8Array): Uint8Array {
  const x = new Uint8Array(65);
  x[0] = NODE;
  x.set(a, 1);
  x.set(b, 33);
  return sha3Bytes(x);
}

/** Every level, leaves first, root last. */
export function merkleLevels(leaves: Uint8Array[]): Uint8Array[][] {
  if (!leaves.length) throw new Error('a tree needs at least one leaf');
  const levels = [leaves];
  while (levels[levels.length - 1].length > 1) {
    const l = levels[levels.length - 1];
    const next: Uint8Array[] = [];
    for (let i = 0; i < l.length; i += 2) next.push(i + 1 < l.length ? nodeHash(l[i], l[i + 1]) : l[i]);
    levels.push(next);
  }
  return levels;
}

export const merkleRoot = (levels: Uint8Array[][]): Uint8Array => levels[levels.length - 1][0];

/** The sibling hashes from leaf `index` up to the root (none where a node is carried up unchanged). */
export function merklePath(levels: Uint8Array[][], index: number): Uint8Array[] {
  const path: Uint8Array[] = [];
  for (let d = 0; d < levels.length - 1; d++) {
    const sib = index ^ 1;
    if (sib < levels[d].length) path.push(levels[d][sib]);
    index >>= 1;
  }
  return path;
}

/** Does `leaf` sit at `index` of a tree of `count` leaves with this root? */
export function merkleVerify(root: Uint8Array, leaf: Uint8Array, index: number, count: number, path: Uint8Array[]): boolean {
  if (!Number.isSafeInteger(index) || index < 0 || index >= count) return false;
  let h = leaf;
  let used = 0;
  let width = count;
  while (width > 1) {
    const sib = index ^ 1;
    if (sib < width) {
      const s = path[used++];
      if (!s || s.length !== 32) return false;
      h = index & 1 ? nodeHash(s, h) : nodeHash(h, s);
    }
    index >>= 1;
    width = Math.ceil(width / 2);
  }
  if (used !== path.length || h.length !== root.length) return false;
  return h.every((v, i) => v === root[i]);
}
