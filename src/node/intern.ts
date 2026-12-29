// Packing for blocks.slim, second version: an address or genesis hash is written once and then named by number.
//
// Without signatures, most of a transaction is the same few long strings: the account, its mining key and
// the genesis hash, 32 random bytes each that no compressor can shrink. The first time one appears it is
// written in full with the number it gets; after that only the number is written. Reading the file from the
// start rebuilds the list, so there is no second file to lose. decode(encode(x)) === x for any JSON.
import { pack, unpack } from './pack.ts';

/** How the parts of a block are written. `begin` starts a read from the first block; `learn` reads in order. */
export interface PartCodec {
  encode(text: string): Buffer;
  decode(data: Buffer): string;
  begin(): void;
  learn(data: Buffer): string;
  /** Forget numbers given out since `mark()`: the block they were for was not saved. */
  mark(): number;
  rollback(mark: number): void;
}

export const PLAIN: PartCodec = { encode: (t) => pack(t), decode: (d) => unpack(d), begin() {}, learn: (d) => unpack(d), mark: () => 0, rollback() {} };

const ADDRESS = 'cog[0-9a-z]{2}_[0-9a-f]{64}_[0-9a-z]{4}';
const ITEM = new RegExp(`${ADDRESS}|(?<="genesis":")[0-9a-f]{64}(?=")`, 'g');
// JSON text never contains raw control characters, so these cannot clash with real content.
const REF = new RegExp(`\\x03([0-9a-z]+)(?:=\\x04(${ADDRESS}|[0-9a-f]{64})|\\x04)`, 'g');

// Part of the file format: changing one character here makes existing files unreadable.
const DICTIONARY = Buffer.from(
  '"type":"key_add","role":"mining","alg":"ML-DSA-87","publicKey":"\x011zt\x02","expiresAt":17,"label":"Hosted mining (any AI)"'
  + '"type":"transfer","to":"\x03","amount":,"memo":"testnet faucet"}"type":"heartbeat","height":,"hash":"\x01w\x02"}"type":"stake"'
  + '{"chainId":"cogito-testnet-1","genesis":"\x030\x04","from":"\x03","alg":"FALCON-1024","signer":"\x03","nonce":'
  + '{"chainId":"cogito-testnet-1","genesis":"\x030\x04","from":"\x03","alg":"ML-DSA-87","signer":"\x03","nonce":1,"timestamp":179'
  + ',"payload":{"type":"commit","round":4,"commitment":"\x01w\x02","agent":{"client":"","model":""}},"signature":"#\x01w\x02"}'
  + ',"payload":{"type":"reveal","round":4,"answer":"","salt":"\x01w\x02","next":{"commitment":"\x01w\x02","agent":{"client":"","model":""}}},"signature":"#\x01w\x02"}'
  + ',"payload":{"type":"reveal","round":4,"answer":"","salt":"\x01w\x02"},"signature":"#\x01w\x02"}',
  'latin1',
);

export class InternCodec implements PartCodec {
  private readonly ids = new Map<string, number>();
  private readonly items = new Map<number, string>();
  private next = 0;

  encode(text: string): Buffer {
    const data = pack(text.replace(ITEM, (item) => {
      const known = this.ids.get(item);
      if (known !== undefined) return `\x03${known.toString(36)}\x04`;
      const id = this.next;
      this.add(id, item);
      return `\x03${id.toString(36)}=\x04${item}`;
    }), DICTIONARY);
    // A wrong number would be somebody else's address, so never save a part that does not read back.
    if (this.decode(data) !== text) throw new Error('a transaction does not read back as it was written');
    return data;
  }

  decode(data: Buffer): string {
    return this.expand(data, false);
  }

  learn(data: Buffer): string {
    return this.expand(data, true);
  }

  begin(): void {
    this.rollback(0);
  }

  mark(): number {
    return this.next;
  }

  rollback(mark: number): void {
    for (const [id, item] of this.items) if (id >= mark) {
      this.items.delete(id);
      this.ids.delete(item);
    }
    this.next = mark;
  }

  private add(id: number, item: string): void {
    this.items.set(id, item);
    this.ids.set(item, id);
    this.next = Math.max(this.next, id + 1);
  }

  private expand(data: Buffer, learn: boolean): string {
    return unpack(data, DICTIONARY).replace(REF, (_, number: string, item?: string) => {
      const id = parseInt(number, 36);
      if (item !== undefined) {
        if (learn) {
          if (this.items.has(id) || this.ids.has(item)) throw new Error(`number ${id} is given out twice`);
          this.add(id, item);
        }
        return item;
      }
      const known = this.items.get(id);
      if (known === undefined) throw new Error(`number ${id} is not known: an earlier block is missing`);
      return known;
    });
  }
}
