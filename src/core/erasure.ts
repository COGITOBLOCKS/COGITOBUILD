// Reed-Solomon erasure code over GF(2^8), systematic: k data pieces and k parity pieces, any k of the 2k rebuild the data.
//
// Parity piece j is the sum over data pieces i of C[j][i]·d_i, with the Cauchy matrix C[j][i] = 1 / (x_j + y_i),
// x_j = k + j, y_i = i (all distinct). Every k×k matrix made of rows of [I; C] can be inverted, which is what makes any
// k pieces enough. Used by the miner history store (PARAMS.storage, history.ts). No dependencies: it is part of consensus.

const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
{
  let x = 1;
  for (let i = 0; i < 255; i++) {
    EXP[i] = x;
    LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d; // x^8 + x^4 + x^3 + x^2 + 1
  }
  for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
}

export const gfMul = (a: number, b: number): number => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
export const gfInv = (a: number): number => {
  if (!a) throw new Error('no inverse of 0');
  return EXP[255 - LOG[a]];
};

/** Row j of the parity matrix, for k data pieces. */
function cauchyRow(k: number, j: number): Uint8Array {
  const row = new Uint8Array(k);
  for (let i = 0; i < k; i++) row[i] = gfInv((k + j) ^ i);
  return row;
}

/** out ^= c · src, byte by byte. */
function addScaled(out: Uint8Array, src: Uint8Array, c: number): void {
  if (!c) return;
  if (c === 1) {
    for (let b = 0; b < out.length; b++) out[b] ^= src[b];
    return;
  }
  const table = new Uint8Array(256);
  for (let v = 1; v < 256; v++) table[v] = EXP[LOG[v] + LOG[c]];
  for (let b = 0; b < out.length; b++) out[b] ^= table[src[b]];
}

/** The k parity pieces for k data pieces of equal length. At most 127 data pieces. */
export function encodeParity(data: Uint8Array[]): Uint8Array[] {
  const k = data.length;
  if (k < 1 || k > 127) throw new Error('1 to 127 data pieces');
  const len = data[0].length;
  if (data.some((d) => d.length !== len)) throw new Error('data pieces must have the same length');
  return Array.from({ length: k }, (_, j) => {
    const row = cauchyRow(k, j);
    const out = new Uint8Array(len);
    for (let i = 0; i < k; i++) addScaled(out, data[i], row[i]);
    return out;
  });
}

/**
 * The k data pieces again, from any k of the 2k pieces. `pieces[i]` is piece i (data for i < k, parity i - k after), or
 * undefined if it is missing.
 */
export function decode(pieces: (Uint8Array | undefined)[], k: number): Uint8Array[] {
  const have = pieces.map((p, i) => (p ? i : -1)).filter((i) => i >= 0).slice(0, k);
  if (have.length < k) throw new Error(`need ${k} pieces, have ${have.length}`);
  const len = pieces[have[0]]!.length;
  // The rows of [I; C] for the pieces we have, then invert with Gauss-Jordan.
  const m = have.map((i) => (i < k ? Uint8Array.from({ length: k }, (_, c) => (c === i ? 1 : 0)) : cauchyRow(k, i - k)));
  const inv = Array.from({ length: k }, (_, r) => Uint8Array.from({ length: k }, (_, c) => (c === r ? 1 : 0)));
  for (let col = 0; col < k; col++) {
    let pivot = col;
    while (pivot < k && !m[pivot][col]) pivot++;
    if (pivot === k) throw new Error('these pieces cannot rebuild the data');
    [m[col], m[pivot]] = [m[pivot], m[col]];
    [inv[col], inv[pivot]] = [inv[pivot], inv[col]];
    const f = gfInv(m[col][col]);
    for (let c = 0; c < k; c++) {
      m[col][c] = gfMul(m[col][c], f);
      inv[col][c] = gfMul(inv[col][c], f);
    }
    for (let r = 0; r < k; r++) {
      if (r === col || !m[r][col]) continue;
      const g = m[r][col];
      for (let c = 0; c < k; c++) {
        m[r][c] ^= gfMul(g, m[col][c]);
        inv[r][c] ^= gfMul(g, inv[col][c]);
      }
    }
  }
  return inv.map((row) => {
    const out = new Uint8Array(len);
    row.forEach((c, j) => addScaled(out, pieces[have[j]]!, c));
    return out;
  });
}
