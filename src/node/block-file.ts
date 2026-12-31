// The saved chain on disk (blocks.slim, without signatures, is in slim-file.ts): blocks.jsonl, one block per line, append-only.
//
// - A block counts as saved only once it is written and flushed to the disk. If that fails (disk full,
//   I/O error) the partial line is removed and append() throws, so the file never has a hole.
// - Only offsets are kept in memory (a few numbers per block and per transaction); blocks are read
//   back from the file when someone asks for them.
// - The format is the one every earlier version wrote.
import { createHash } from 'node:crypto';
import { appendFileSync, closeSync, existsSync, fstatSync, fsyncSync, ftruncateSync, openSync, readSync, writeSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Block } from '../core/chain.ts';
import type { BlockStore } from '../core/block-store.ts';
import type { Tx } from '../core/tx.ts';
import { readLineSpans, type LineSpan } from './jsonl.ts';
import { PLAIN, type PartCodec } from './intern.ts';

export type BlockHeader = Omit<Block, 'txs'>;

/** Thrown when the file is damaged before its last line. */
export class BlockFileError extends Error {
  readonly height: number;
  constructor(height: number, message: string) {
    super(message);
    this.height = height;
  }
}

/** The disk calls that can fail, replaceable in tests. */
export interface DiskIo {
  write(fd: number, data: Buffer, offset: number, length: number, position: number): number;
  fsync(fd: number): void;
}
const realIo: DiskIo = { write: (fd, d, o, l, p) => writeSync(fd, d, o, l, p), fsync: fsyncSync };

/** For tools that write a copy next to the original: they call flush() once at the end. */
export const NO_FLUSH: DiskIo = { ...realIo, fsync: () => {} };

interface Entry {
  start: number;
  /** End of the JSON text (the line ending is not included). */
  end: number;
  /** Length in characters, as the API has always reported it. */
  chars: number;
  timestamp: number;
  /** Byte offset of each transaction from `start`, then the offset just past the last one. */
  txAt: Uint32Array;
}

const TXS_KEY = '"txs":[';

/** Where each transaction sits inside a block's JSON text. */
function locateTxs(text: string, block: Block): Uint32Array {
  const strings = block.txs.map((t) => JSON.stringify(t));
  const at = text.indexOf(TXS_KEY) + TXS_KEY.length;
  if (at < TXS_KEY.length || !text.startsWith(`${strings.join(',')}]`, at)) throw new Error('unexpected block layout');
  const out = new Uint32Array(strings.length + 1);
  let pos = Buffer.byteLength(text.slice(0, at));
  strings.forEach((s, i) => {
    out[i] = pos;
    pos += Buffer.byteLength(s) + 1; // the comma after it (or the closing bracket)
  });
  out[strings.length] = strings.length ? pos - 1 : pos;
  return out;
}

export class BlockFile implements BlockStore {
  readonly path: string;
  protected readonly fd: number;
  protected readonly io: DiskIo;
  protected readonly entries: Entry[] = [];
  /** Where the next block goes: just past the last complete line. */
  protected end = 0;
  private loaded = false;


  constructor(path: string, io: DiskIo = realIo) {
    this.path = path;
    this.io = io;
    const isNew = !existsSync(path);
    this.fd = openSync(path, isNew ? 'w+' : 'r+');
    if (isNew) syncFolder(dirname(path));
  }

  get length(): number {
    return this.entries.length;
  }

  close(): void {
    closeSync(this.fd);
  }

  /**
   * Read the file from the start and index it, handing out one block at a time. The caller applies each
   * block. A last line that was cut off (the machine stopped during a write) is moved to
   * `<file>.torn` and removed: that block was never accepted, so no one has seen it.
   */
  *load(onTorn: (bytes: number) => void = () => {}): Generator<Block> {
    if (this.loaded) throw new Error('already loaded');
    let held: LineSpan | null = null;
    for (const span of this.scan()) {
      if (held) yield this.index(held);
      held = span;
    }
    if (held) {
      let whole = true;
      try {
        JSON.parse(held.text);
      } catch {
        whole = held.terminated; // a complete but unreadable line is damage, not a cut-off write
      }
      if (whole) {
        yield this.index(held);
        if (!held.terminated) this.writeAll(Buffer.from('\n'), this.end - 1);
      } else {
        appendFileSync(`${this.path}.torn`, this.read(held.start, held.next));
        ftruncateSync(this.fd, held.start);
        this.io.fsync(this.fd);
        onTorn(held.next - held.start);
      }
    }
    this.loaded = true;
  }

  /** Each saved block's text and place in the file, in order. */
  protected scan(): Generator<LineSpan> {
    return readLineSpans(this.path);
  }

  protected locate(span: LineSpan, block: Block): Uint32Array {
    return locateTxs(span.text, block);
  }

  /** What to write for a block, and where its JSON (or packed data) and transactions sit in that. */
  protected encode(text: string, block: Block): { data: Buffer; start: number; end: number; txAt: Uint32Array } {
    const data = Buffer.from(`${text}\n`);
    return { data, start: 0, end: data.length - 1, txAt: locateTxs(text, block) };
  }

  /** Length of the block's full JSON text, for one saved as `text`. */
  protected fullChars(text: string, _block: Block): number {
    return text.length;
  }

  private index(span: LineSpan): Block {
    const height = this.entries.length + 1;
    let block: Block;
    try {
      block = JSON.parse(span.text) as Block;
    } catch {
      throw new BlockFileError(height, `block ${height} is unreadable`);
    }
    if (block.height !== height) throw new BlockFileError(height, `expected block ${height}, found block ${block.height}`);
    this.entries.push({ start: span.start, end: span.end, chars: this.fullChars(span.text, block), timestamp: block.timestamp, txAt: this.locate(span, block) });
    this.end = span.terminated ? span.next : span.next + 1;
    return block;
  }

  append(block: Block): void {
    if (!this.loaded) throw new Error('load the saved chain before adding to it');
    if (block.height !== this.entries.length + 1) throw new Error(`cannot save block ${block.height} after block ${this.entries.length}`);
    const text = JSON.stringify(block);
    const { data, start, end, txAt } = this.encode(text, block);
    try {
      this.writeAll(data, this.end);
    } catch (e) {
      // Take back whatever was written. If even that fails, the next append overwrites it, and a
      // restart sees a cut-off last line.
      try {
        ftruncateSync(this.fd, this.end);
      } catch {}
      throw new Error(`cannot save block ${block.height}: ${(e as Error).message}`, { cause: e });
    }
    this.entries.push({ start: this.end + start, end: this.end + end, chars: this.fullChars(text, block), timestamp: block.timestamp, txAt });
    this.end += data.length;
  }

  protected writeAll(data: Buffer, position: number): void {
    for (let done = 0; done < data.length; ) {
      const n = this.io.write(this.fd, data, done, data.length - done, position + done);
      if (n <= 0) throw new Error('the disk accepted no data');
      done += n;
    }
    this.io.fsync(this.fd);
  }

  protected read(start: number, end: number): Buffer {
    const out = Buffer.allocUnsafe(end - start);
    for (let done = 0; done < out.length; ) {
      const n = readSync(this.fd, out, done, out.length - done, start + done);
      if (n === 0) throw new Error(`${this.path} is shorter than expected`);
      done += n;
    }
    return out;
  }

  /** A block's JSON text, exactly as it was first saved. */
  text(height: number): Buffer | undefined {
    const e = this.entries[height - 1];
    return e && this.read(e.start, e.end);
  }

  block(height: number): Block | undefined {
    const text = this.text(height);
    return text && (JSON.parse(text.toString('utf8')) as Block);
  }

  tx(height: number, index: number): Tx | undefined {
    const e = this.entries[height - 1];
    if (!e || index < 0 || index >= e.txAt.length - 1) return undefined;
    const last = index === e.txAt.length - 2;
    return JSON.parse(this.read(e.start + e.txAt[index], e.start + e.txAt[index + 1] - (last ? 0 : 1)).toString('utf8')) as Tx;
  }

  timestamp(height: number): number | undefined {
    return this.entries[height - 1]?.timestamp;
  }

  txCount(height: number): number {
    const e = this.entries[height - 1];
    return e ? e.txAt.length - 1 : 0;
  }

  /** A block without its transactions, read without touching them. */
  header(height: number): (BlockHeader & { txCount: number; bytes: number }) | undefined {
    const e = this.entries[height - 1];
    if (!e) return undefined;
    const head = this.read(e.start, e.start + e.txAt[0]);
    const tail = this.read(e.start + e.txAt[e.txAt.length - 1], e.end);
    const { txs: _none, ...rest } = JSON.parse(Buffer.concat([head, tail]).toString('utf8')) as Block;
    return { ...rest, txCount: e.txAt.length - 1, bytes: e.chars };
  }

  /** Full blocks from `from` upwards as a JSON array, straight from the file: at most `limit` blocks,
   *  and no more than `maxBytes` unless the first block alone is bigger. Undefined if the first one's
   *  signatures are archived. */
  json(from: number, limit: number, maxBytes: number): Buffer | undefined {
    const texts = this.texts(from, limit, maxBytes);
    return texts && Buffer.concat([Buffer.from('['), ...texts.flatMap((t, i) => (i ? [Buffer.from(','), t] : [t])), Buffer.from(']')]);
  }

  /** The blocks of json(), one by one. */
  texts(from: number, limit: number, maxBytes: number): Buffer[] | undefined {
    const parts: Buffer[] = [];
    let size = 0;
    for (let h = Math.max(1, from); h <= this.entries.length && h < from + limit; h++) {
      const text = this.text(h);
      if (!text && !parts.length) return undefined;
      if (!text) break;
      size += text.length;
      if (parts.length && size > maxBytes) break;
      parts.push(text);
    }
    return parts;
  }

  flush(): void {
    fsyncSync(this.fd);
  }
}

const MAGIC_BYTES = 8;
const MARKER = Buffer.from('\x02COGBLK\x03'); // starts every record
const RECORD_HEAD = MARKER.length + 8; // then 4 bytes length, 4 bytes checksum of length and body
const checksum = (size: Buffer, body: Buffer) => createHash('sha256').update(size).update(body).digest().subarray(0, 4);

/**
 * The same chain in about half the space (blocks.cog, made by src/tools/compact-chain.ts).
 *
 * File: MAGIC, then one record per block: MARKER, length, checksum, then
 *   number of parts, the length of each part, the parts.
 * Part 0 is the block without its transactions; then one part per transaction. Each is packed on its own
 * (pack.ts), so one transaction can be read without the rest of the block.
 */
export class PackedBlockFile extends BlockFile {
  private readonly codec: PartCodec;

  constructor(path: string, io?: DiskIo, magic = 'COGBLK1\n', codec: PartCodec = PLAIN) {
    super(path, io);
    this.codec = codec;
    const MAGIC = Buffer.from(magic);
    const size = fstatSync(this.fd).size;
    if (size < MAGIC.length) this.writeAll(MAGIC, 0); // new, or stopped while being created
    else if (!this.read(0, MAGIC.length).equals(MAGIC)) throw new Error(`${path} is not the kind of chain file its name says`);
    this.end = MAGIC_BYTES;
  }

  protected override *scan(): Generator<LineSpan> {
    this.codec.begin();
    const size = fstatSync(this.fd).size;
    for (let at = MAGIC_BYTES; at < size; ) {
      const start = at + RECORD_HEAD;
      const head = this.read(at, Math.min(start, size));
      const next = head.length === RECORD_HEAD && head.subarray(0, MARKER.length).equals(MARKER) ? start + head.readUInt32LE(MARKER.length) : Infinity;
      if (next <= size && next > start) {
        const body = this.read(start, next);
        if (checksum(head.subarray(MARKER.length, MARKER.length + 4), body).equals(head.subarray(MARKER.length + 4))) {
          yield { text: this.learn(body), start, end: next, next, terminated: true };
          at = next;
          continue;
        }
      }
      // Unreadable. If more records follow, this one is damaged; if not, it is a write that never finished.
      const after = this.findMarker(at + 1, size);
      yield { text: '', start: at, end: after ?? size, next: after ?? size, terminated: after !== undefined };
      at = after ?? size;
    }
  }

  /** '' if the block names something from an earlier block that could not be read. */
  private learn(body: Buffer): string {
    const mark = this.codec.mark();
    try {
      return joinBlock(splitParts(body).map((p) => this.codec.learn(p)));
    } catch {
      this.codec.rollback(mark);
      return '';
    }
  }

  override append(block: Block): void {
    const mark = this.codec.mark();
    try {
      super.append(block);
    } catch (e) {
      this.codec.rollback(mark);
      throw e;
    }
  }

  private findMarker(from: number, size: number): number | undefined {
    const step = 8 * 1024 * 1024;
    for (let at = from; at < size; at += step) {
      const i = this.read(at, Math.min(size, at + step + MARKER.length)).indexOf(MARKER);
      if (i !== -1) return at + i;
    }
    return undefined;
  }

  spans(): Generator<LineSpan> {
    return this.scan();
  }

  protected override locate(span: LineSpan): Uint32Array {
    return partOffsets(this.read(span.start, span.start + 4 * (1 + this.read(span.start, span.start + 4).readUInt32LE(0))));
  }

  protected override encode(text: string, block: Block) {
    const at = locateTxs(text, block);
    const bytes = Buffer.from(text);
    const texts = [Buffer.concat([bytes.subarray(0, at[0]), bytes.subarray(at[at.length - 1])]).toString('utf8'), ...block.txs.map((t) => JSON.stringify(t))];
    const parts = texts.map((t) => this.codec.encode(t));
    const table = Buffer.alloc(4 * (1 + parts.length));
    table.writeUInt32LE(parts.length, 0);
    parts.forEach((p, i) => table.writeUInt32LE(p.length, 4 * (i + 1)));
    const body = Buffer.concat([table, ...parts]);
    const size = Buffer.alloc(4);
    size.writeUInt32LE(body.length);
    return { data: Buffer.concat([MARKER, size, checksum(size, body), body]), start: RECORD_HEAD, end: RECORD_HEAD + body.length, txAt: partOffsets(table) };
  }

  override text(height: number): Buffer | undefined {
    const e = this.entries[height - 1];
    return e && Buffer.from(joinBlock(splitParts(this.read(e.start, e.end)).map((p) => this.codec.decode(p))));
  }

  override tx(height: number, index: number): Tx | undefined {
    const e = this.entries[height - 1];
    if (!e || index < 0 || index >= e.txAt.length - 1) return undefined;
    return JSON.parse(this.codec.decode(this.read(e.start + e.txAt[index], e.start + e.txAt[index + 1]))) as Tx;
  }

  override header(height: number): (BlockHeader & { txCount: number; bytes: number }) | undefined {
    const e = this.entries[height - 1];
    if (!e) return undefined;
    const { txs: _none, ...rest } = JSON.parse(this.codec.decode(this.read(e.start + 4 * (e.txAt.length + 1), e.start + e.txAt[0]))) as Block;
    return { ...rest, txCount: e.txAt.length - 1, bytes: e.chars };
  }
}

/** Where each transaction's part starts in a record, then where the last one ends. */
function partOffsets(table: Buffer): Uint32Array {
  const n = table.readUInt32LE(0);
  const out = new Uint32Array(n);
  let at = 4 * (1 + n);
  for (let i = 0; i < n; i++) out[i] = at += table.readUInt32LE(4 * (i + 1));
  return out;
}

function splitParts(body: Buffer): Buffer[] {
  const at = partOffsets(body);
  return Array.from(at, (end, i) => body.subarray(i ? at[i - 1] : 4 * (1 + at.length), end));
}

function joinBlock([shell, ...txs]: string[]): string {
  const at = shell.indexOf(TXS_KEY) + TXS_KEY.length;
  return shell.slice(0, at) + txs.join(',') + shell.slice(at);
}

/** Every block text that can still be read from a damaged file ('' for one that cannot). */
export function* salvage(path: string): Generator<string> {
  if (!path.endsWith('.cog')) {
    for (const span of readLineSpans(path)) yield span.text;
    return;
  }
  const file = new PackedBlockFile(path);
  try {
    for (const span of file.spans()) yield span.text;
  } finally {
    file.close();
  }
}

/** Make a newly created file's name durable too. Not possible on Windows, where it is not needed. */
export function syncFolder(dir: string): void {
  try {
    const fd = openSync(dir, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {}
}
