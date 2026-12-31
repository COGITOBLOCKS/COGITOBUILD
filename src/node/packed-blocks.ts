// Blocks on their way from one node to another: the same blocks as the JSON list, in about half the bytes.
//
// Signatures and hashes travel as raw bytes instead of hex, and an address is written once per answer, then
// named by number (see intern.ts). Nothing depends on this for safety: the receiver checks every block it
// unpacks exactly as it would one that came as JSON.
import type { Block } from '../core/chain.ts';
import { InternCodec } from './intern.ts';

export const PACKED_TYPE = 'application/x-cogita-blocks';
const MAGIC = Buffer.from('COGPACK1');

/** Layout: "COGPACK1", then for each block the length of its data (4 bytes) and the data. */
export function packBlocks(texts: Buffer[]): Buffer {
  const codec = new InternCodec();
  const parts: Buffer[] = [MAGIC];
  for (const text of texts) {
    const data = codec.encode(text.toString('utf8'));
    const size = Buffer.alloc(4);
    size.writeUInt32LE(data.length);
    parts.push(size, data);
  }
  return Buffer.concat(parts);
}

export function unpackBlocks(data: Buffer): Block[] {
  if (!data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error('not packed blocks');
  const codec = new InternCodec();
  const out: Block[] = [];
  for (let at = MAGIC.length; at < data.length; ) {
    const next = at + 4 + (at + 4 <= data.length ? data.readUInt32LE(at) : Infinity);
    if (next > data.length) throw new Error('packed blocks were cut off');
    out.push(JSON.parse(codec.learn(data.subarray(at + 4, next))) as Block);
    at = next;
  }
  return out;
}
