// The saved chain without its signatures: blocks.slim, about 3% of the size of blocks.jsonl.
//
// Signatures are 91% of a chain. They matter when a block arrives: every one is checked then. Afterwards the
// block hash vouches for them, because it covers the hash of every transaction, signature included. So:
//
//   blocks.slim      every block, with each signature replaced by "#" and the hash of its transaction
//   signatures/      the signatures themselves, 1,000 blocks to a file; older files can be moved to an archive
//   signatures/answers/   those of batched mining answers (PARAMS.batching), which may be deleted after 7 days
//
// A block is saved in both before it counts. While its signatures file is here, a block reads back byte for
// byte as it was made. Without it everything but the signatures is still here: balances, history, hashes.
import { createHash } from 'node:crypto';
import { closeSync, existsSync, fstatSync, fsyncSync, ftruncateSync, mkdirSync, openSync, readdirSync, readSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { rememberTxHash, type Block } from '../core/chain.ts';
import { answerSignaturesExpired, answersBatched } from '../core/schedule.ts';
import { isAnswer, txHash, type Tx } from '../core/tx.ts';
import { SIG_BYTES, algOfAddress } from '../core/crypto.ts';
import { InternCodec } from './intern.ts';
import { PackedBlockFile, syncFolder, type DiskIo } from './block-file.ts';

export const BLOCKS_PER_FILE = 1_000;
/** Inside signatures/: files brought back from the archive for a while (signature-archive.ts). */
export const FETCHED = 'fetched';
/** Version 2 writes addresses once (intern.ts). A version 1 file stays version 1 until it is converted. */
const MAGIC = { 1: 'COGSLM1\n', 2: 'COGSLM2\n' } as const;
const MARK = '#';
const RECORD_HEAD = 12; // height, length, checksum of both and the body
const isHex = (s: string) => s.length % 2 === 0 && /^[0-9a-f]*$/.test(s);
const checksum = (head: Buffer, body: Buffer) => createHash('sha256').update(head.subarray(0, 8)).update(body).digest().subarray(0, 4);

export const signaturesFileName = (height: number): string => {
  const first = Math.floor((height - 1) / BLOCKS_PER_FILE) * BLOCKS_PER_FILE + 1;
  return `${String(first).padStart(9, '0')}-${String(first + BLOCKS_PER_FILE - 1).padStart(9, '0')}.sig`;
};

/** The signatures of each block: its own first, then one per transaction. */
class SignatureFiles {
  private readonly dir: string;
  private readonly io: DiskIo;
  private fd: number | null = null;
  private name = '';
  private end = 0;
  /** Block height → where its record starts, for the files read so far. */
  private readonly at = new Map<string, Map<number, number>>();

  constructor(dir: string, io: DiskIo) {
    this.dir = dir;
    this.io = io;
  }

  append(height: number, signatures: string[]): void {
    const body = Buffer.concat(signatures.flatMap((s) => {
      // Hex is stored as bytes. Anything else (never seen on the testnet) is kept as text.
      const hex = isHex(s);
      const data = Buffer.from(s, hex ? 'hex' : 'utf8');
      const head = Buffer.alloc(4);
      head.writeUInt32LE(data.length * 2 + (hex ? 0 : 1));
      return [head, data];
    }));
    const head = Buffer.alloc(RECORD_HEAD);
    head.writeUInt32LE(height, 0);
    head.writeUInt32LE(body.length, 4);
    checksum(head, body).copy(head, 8);
    const data = Buffer.concat([head, body]);
    this.openFor(height);
    try {
      for (let done = 0; done < data.length; ) {
        const n = this.io.write(this.fd!, data, done, data.length - done, this.end + done);
        if (n <= 0) throw new Error('the disk accepted no data');
        done += n;
      }
      this.io.fsync(this.fd!);
    } catch (e) {
      try { ftruncateSync(this.fd!, this.end); } catch {}
      throw e;
    }
    this.index(this.name).set(height, this.end);
    this.end += data.length;
  }

  read(height: number): string[] | undefined {
    const name = signaturesFileName(height);
    let fd: number;
    try {
      const here = join(this.dir, name);
      fd = openSync(existsSync(here) ? here : join(this.dir, FETCHED, name), 'r');
    } catch {
      return undefined; // archived
    }
    try {
      const at = this.index(name, fd).get(height);
      if (at === undefined) return undefined;
      const head = readAt(fd, at, RECORD_HEAD);
      const body = head && readAt(fd, at + RECORD_HEAD, head.readUInt32LE(4));
      if (!body || head.readUInt32LE(0) !== height || !checksum(head, body).equals(head.subarray(8))) return undefined;
      const out: string[] = [];
      for (let i = 0; i < body.length; ) {
        const n = body.readUInt32LE(i);
        const next = i + 4 + (n >> 1);
        out.push(body.toString(n & 1 ? 'utf8' : 'hex', i + 4, next));
        i = next;
      }
      return out;
    } finally {
      closeSync(fd);
    }
  }

  close(): void {
    if (this.fd !== null) closeSync(this.fd);
    this.fd = null;
  }

  flush(): void {
    if (this.fd !== null) fsyncSync(this.fd);
  }

  /** Open the file `height` belongs in, ready to write right after the block before it. */
  private openFor(height: number): void {
    const name = signaturesFileName(height);
    if (this.fd !== null && this.name === name) return;
    this.flush(); // a converter does not flush every block
    this.close();
    const path = join(this.dir, name);
    const isNew = !existsSync(path);
    if (!existsSync(this.dir)) {
      mkdirSync(this.dir, { recursive: true });
      syncFolder(join(this.dir, '..'));
    }
    this.fd = openSync(path, isNew ? 'w+' : 'r+');
    this.name = name;
    if (isNew) syncFolder(this.dir);
    this.at.delete(name);
    const index = this.index(name, this.fd);
    // Signatures go first, so a stop between the two writes leaves some for a block that was never saved.
    this.end = 0;
    for (const [h, at] of index) {
      if (h >= height) index.delete(h);
      else this.end = Math.max(this.end, at + RECORD_HEAD + readAt(this.fd, at, RECORD_HEAD)!.readUInt32LE(4));
    }
    ftruncateSync(this.fd, this.end);
  }

  private index(name: string, fd?: number): Map<number, number> {
    let map = this.at.get(name);
    if (!map) {
      this.at.set(name, (map = new Map()));
      if (fd !== undefined) {
        const size = fstatSync(fd).size;
        for (let at = 0; at + RECORD_HEAD <= size; ) {
          const head = readAt(fd, at, RECORD_HEAD)!;
          const next = at + RECORD_HEAD + head.readUInt32LE(4);
          if (next > size || signaturesFileName(head.readUInt32LE(0)) !== name) break; // cut off
          map.set(head.readUInt32LE(0), at);
          at = next;
        }
      }
    }
    return map;
  }
}

function readAt(fd: number, start: number, length: number): Buffer | undefined {
  const out = Buffer.allocUnsafe(length);
  for (let done = 0; done < length; ) {
    const n = readSync(fd, out, done, length - done, start + done);
    if (n === 0) return undefined;
    done += n;
  }
  return out;
}

export function slimVersion(path: string): 1 | 2 {
  if (!existsSync(path)) return 2;
  const fd = openSync(path, 'r');
  try {
    return readAt(fd, 0, MAGIC[1].length)?.toString('latin1') === MAGIC[1] ? 1 : 2;
  } finally {
    closeSync(fd);
  }
}

/** The blocks of a blocks.slim as they are saved: "#" and a hash for each signature. */
export function openSlimmed(path: string, version = slimVersion(path), io?: DiskIo): PackedBlockFile {
  return new PackedBlockFile(path, io, MAGIC[version], version === 2 ? new InternCodec() : undefined);
}

export class SlimBlockFile extends PackedBlockFile {
  private readonly signatures: SignatureFiles;
  private readonly answers: SignatureFiles;
  private readonly answersDir: string;

  constructor(path: string, signaturesDir: string, io?: DiskIo, version = slimVersion(path)) {
    super(path, io, MAGIC[version], version === 2 ? new InternCodec() : undefined);
    this.signatures = new SignatureFiles(signaturesDir, this.io);
    this.answersDir = join(signaturesDir, 'answers');
    this.answers = new SignatureFiles(this.answersDir, this.io);
  }

  override *load(onTorn?: (bytes: number) => void): Generator<Block> {
    for (const block of super.load(onTorn)) {
      for (const tx of block.txs) remember(tx);
      yield block;
    }
  }

  override append(block: Block): void {
    if (block.height !== this.length + 1) throw new Error(`cannot save block ${block.height} after block ${this.length}`);
    try {
      const { answers, others } = split(block);
      // Another node may have deleted them already: then there is nothing to keep here either.
      if (answers.length && !answers.some((t) => isArchived(t.signature))) this.answers.append(block.height, answers.map((t) => t.signature));
      this.signatures.append(block.height, [block.signature, ...others.map((t) => t.signature)]);
    } catch (e) {
      throw new Error(`cannot save block ${block.height}: ${(e as Error).message}`, { cause: e });
    }
    super.append({ ...block, signature: MARK, txs: block.txs.map((t) => ({ ...t, signature: isArchived(t.signature) ? t.signature : MARK + txHash(t) })) });
  }

  protected override fullChars(text: string, block: Block): number {
    return text.length + 2 * SIG_BYTES[algOfAddress(block.proposer)] - MARK.length + block.txs.reduce((n, t) => n + fullTxChars(t) - JSON.stringify(t).length, 0);
  }

  /**
   * Delete the signatures of batched answers that every node may now do without: whole files, once their last
   * block is old enough. Returns how many files went.
   */
  pruneAnswers(now = Date.now()): number {
    if (!existsSync(this.answersDir)) return 0;
    let gone = 0;
    for (const f of readdirSync(this.answersDir)) {
      const last = Number(/^\d+-(\d+)\.sig$/.exec(f)?.[1]);
      if (!last || last >= this.length || !answerSignaturesExpired(last, this.timestamp(last)!, now)) continue;
      rmSync(join(this.answersDir, f));
      gone++;
    }
    return gone;
  }

  /**
   * The whole block, byte for byte as it was made; undefined once its signatures are archived. Only the signatures
   * of old answers may be missing ("#…"), as another node accepts them that way.
   */
  override text(height: number): Buffer | undefined {
    const block = this.whole(height);
    if (block?.txs.some((t) => isArchived(t.signature)) && !answerSignaturesExpired(height, block.timestamp, Date.now())) return undefined;
    return block && Buffer.from(JSON.stringify(block));
  }

  /** With its signatures if they are here, else without them (each reads "#…"). */
  override block(height: number): Block | undefined {
    return this.whole(height) ?? this.slim(height);
  }

  private slim(height: number): Block | undefined {
    const text = super.text(height);
    if (!text) return undefined;
    const block = JSON.parse(text.toString('utf8')) as Block;
    for (const tx of block.txs) remember(tx);
    return block;
  }

  private whole(height: number): Block | undefined {
    const block = this.slim(height);
    const s = block && this.signatures.read(height);
    if (!s) return undefined;
    const { answers, others } = split(block);
    if (s.length !== others.length + 1) return undefined;
    const a = answers.length ? this.answers.read(height) : [];
    if (a && a.length !== answers.length) return undefined;
    const inBatch = new Set(answers);
    let nextAnswer = 0;
    let nextOther = 1;
    // The keys keep their order, so the text comes out as it went in.
    const txs = block.txs.map((t) => {
      const signature = inBatch.has(t) ? a?.[nextAnswer++] ?? t.signature : s[nextOther++];
      return { ...t, signature };
    });
    // Proof that these are the very signatures the block was made with.
    for (const [i, t] of txs.entries()) {
      const saved = block.txs[i].signature;
      if (t.signature === saved) remember(t);
      else if (txHash(t) !== saved.slice(1)) return undefined;
    }
    return { ...block, txs, signature: s[0] };
  }

  override tx(height: number, index: number): Tx | undefined {
    const tx = super.tx(height, index);
    if (tx) remember(tx);
    return tx;
  }

  override close(): void {
    this.signatures.close();
    this.answers.close();
    super.close();
  }

  override flush(): void {
    this.signatures.flush();
    this.answers.flush();
    super.flush();
  }
}

/** The transactions whose signatures go to signatures/answers, and the rest. */
function split(block: Block): { answers: Tx[]; others: Tx[] } {
  const batched = answersBatched(block.height);
  return { answers: block.txs.filter((t) => batched && isAnswer(t)), others: block.txs.filter((t) => !(batched && isAnswer(t))) };
}

/** The hash cannot be worked out without the signature, so use the one that was saved. */
const remember = (tx: Tx) => rememberTxHash(tx, tx.signature.slice(1));

/** Has this signature been moved to the archive? (What is left is "#" and a hash.) */
export const isArchived = (signature: string): boolean => signature.startsWith(MARK);

/** Length of a transaction's JSON text with its signature, also when that is archived. */
export function fullTxChars(tx: Tx): number {
  const chars = JSON.stringify(tx).length;
  return isArchived(tx.signature) ? chars - tx.signature.length + 2 * SIG_BYTES[tx.alg] : chars;
}

/** Every block of a blocks.slim, without its signatures. For tools; the node may be running. */
export function* readSlim(path: string): Generator<Block> {
  const file = openSlimmed(path);
  try {
    for (const span of file.spans()) {
      if (!span.text) return; // being written right now
      const block = JSON.parse(span.text) as Block;
      for (const tx of block.txs) remember(tx);
      yield block;
    }
  } finally {
    file.close();
  }
}
