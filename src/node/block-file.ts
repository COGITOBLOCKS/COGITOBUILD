// The saved chain on disk: blocks.jsonl, one block per line, append-only.
//
// - A block counts as saved only once it is written and flushed to the disk. If that fails (disk full,
//   I/O error) the partial line is removed and append() throws, so the file never has a hole.
// - Only offsets are kept in memory (a few numbers per block and per transaction); blocks are read
//   back from the file when someone asks for them.
// - The format is the one every earlier version wrote.
import { appendFileSync, closeSync, existsSync, fsyncSync, ftruncateSync, openSync, readSync, writeSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Block } from '../core/chain.ts';
import type { BlockStore } from '../core/block-store.ts';
import type { Tx } from '../core/tx.ts';
import { readLineSpans, type LineSpan } from './jsonl.ts';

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
  private readonly fd: number;
  private readonly io: DiskIo;
  private readonly entries: Entry[] = [];
  /** Where the next block goes: just past the last complete line. */
  private end = 0;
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
    for (const span of readLineSpans(this.path)) {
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
        appendFileSync(`${this.path}.torn`, `${held.text}\n`);
        ftruncateSync(this.fd, held.start);
        this.io.fsync(this.fd);
        onTorn(held.next - held.start);
      }
    }
    this.loaded = true;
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
    this.entries.push({ start: span.start, end: span.end, chars: span.text.length, timestamp: block.timestamp, txAt: locateTxs(span.text, block) });
    this.end = span.terminated ? span.next : span.next + 1;
    return block;
  }

  append(block: Block): void {
    if (!this.loaded) throw new Error('load the saved chain before adding to it');
    if (block.height !== this.entries.length + 1) throw new Error(`cannot save block ${block.height} after block ${this.entries.length}`);
    const text = JSON.stringify(block);
    const txAt = locateTxs(text, block);
    const line = Buffer.from(`${text}\n`);
    try {
      this.writeAll(line, this.end);
    } catch (e) {
      // Take back whatever was written. If even that fails, the next append overwrites it, and a
      // restart sees a cut-off last line.
      try {
        ftruncateSync(this.fd, this.end);
      } catch {}
      throw new Error(`cannot save block ${block.height}: ${(e as Error).message}`, { cause: e });
    }
    this.entries.push({ start: this.end, end: this.end + line.length - 1, chars: text.length, timestamp: block.timestamp, txAt });
    this.end += line.length;
  }

  private writeAll(data: Buffer, position: number): void {
    for (let done = 0; done < data.length; ) {
      const n = this.io.write(this.fd, data, done, data.length - done, position + done);
      if (n <= 0) throw new Error('the disk accepted no data');
      done += n;
    }
    this.io.fsync(this.fd);
  }

  private read(start: number, end: number): Buffer {
    const out = Buffer.allocUnsafe(end - start);
    for (let done = 0; done < out.length; ) {
      const n = readSync(this.fd, out, done, out.length - done, start + done);
      if (n === 0) throw new Error(`${this.path} is shorter than expected`);
      done += n;
    }
    return out;
  }

  block(height: number): Block | undefined {
    const e = this.entries[height - 1];
    return e && (JSON.parse(this.read(e.start, e.end).toString('utf8')) as Block);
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
   *  and no more than `maxBytes` unless the first block alone is bigger. */
  json(from: number, limit: number, maxBytes: number): Buffer {
    const parts: Buffer[] = [Buffer.from('[')];
    let size = 0;
    for (let h = Math.max(1, from); h <= this.entries.length && h < from + limit; h++) {
      const e = this.entries[h - 1];
      size += e.end - e.start;
      if (parts.length > 1 && size > maxBytes) break;
      if (parts.length > 1) parts.push(Buffer.from(','));
      parts.push(this.read(e.start, e.end));
    }
    parts.push(Buffer.from(']'));
    return Buffer.concat(parts);
  }

  flush(): void {
    fsyncSync(this.fd);
  }
}

/** Make a newly created file's name durable too. Not possible on Windows, where it is not needed. */
function syncFolder(dir: string): void {
  try {
    const fd = openSync(dir, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
  } catch {}
}
