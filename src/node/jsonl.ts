// Reads a JSON-lines file one line at a time.
//
// The saved chain (blocks.jsonl) grows without limit. Reading it into one string fails once the
// file is bigger than the largest string V8 allows (about 512 MB: ERR_STRING_TOO_LONG), which
// stopped the node from starting. This reads it in chunks instead, so the file size no longer
// matters; only one line (one block) is held as text at a time.
import { closeSync, openSync, readSync } from 'node:fs';

const NEWLINE = 0x0a;

export interface LineSpan {
  text: string;
  /** Byte offsets: where the text starts, where it ends (without the line ending), where the next line starts. */
  start: number;
  end: number;
  next: number;
  /** False only for a last line with no line ending. */
  terminated: boolean;
}

/** Yields each non-empty line of the file, without its line ending. */
export function* readLines(path: string, chunkBytes = 8 * 1024 * 1024): Generator<string> {
  for (const span of readLineSpans(path, chunkBytes)) yield span.text;
}

/** The same, with where each line sits in the file. */
export function* readLineSpans(path: string, chunkBytes = 8 * 1024 * 1024): Generator<LineSpan> {
  const fd = openSync(path, 'r');
  try {
    const chunk = Buffer.allocUnsafe(chunkBytes);
    let parts: Buffer[] = []; // the start of a line that continues in the next chunk
    let chunkAt = 0; // file offset of the chunk
    let lineAt = 0; // file offset of the line being read
    for (;;) {
      const n = readSync(fd, chunk, 0, chunkBytes, null);
      if (n === 0) break;
      let start = 0;
      for (let i = chunk.indexOf(NEWLINE, 0); i !== -1 && i < n; i = chunk.indexOf(NEWLINE, i + 1)) {
        parts.push(chunk.subarray(start, i));
        const bytes = join(parts);
        parts = [];
        start = i + 1;
        const next = chunkAt + start;
        if (bytes.length) yield { text: bytes.toString('utf8'), start: lineAt, end: lineAt + bytes.length, next, terminated: true };
        lineAt = next;
      }
      // Copy the rest: the chunk buffer is reused by the next read.
      if (start < n) parts.push(Buffer.from(chunk.subarray(start, n)));
      chunkAt += n;
    }
    const bytes = join(parts);
    if (bytes.length) yield { text: bytes.toString('utf8'), start: lineAt, end: lineAt + bytes.length, next: chunkAt, terminated: false };
  } finally {
    closeSync(fd);
  }
}

// Joining the bytes before decoding keeps a character that was split between two chunks intact.
function join(parts: Buffer[]): Buffer {
  const bytes = parts.length === 1 ? parts[0] : Buffer.concat(parts);
  return bytes.at(-1) === 0x0d ? bytes.subarray(0, -1) : bytes;
}
