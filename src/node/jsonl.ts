// Reads a JSON-lines file one line at a time.
//
// The saved chain (blocks.jsonl) grows without limit. Reading it into one string fails once the
// file is bigger than the largest string V8 allows (about 512 MB: ERR_STRING_TOO_LONG), which
// stopped the node from starting. This reads it in chunks instead, so the file size no longer
// matters; only one line (one block) is held as text at a time.
import { closeSync, openSync, readSync } from 'node:fs';

const NEWLINE = 0x0a;

/** Yields each non-empty line of the file, without its line ending. */
export function* readLines(path: string, chunkBytes = 8 * 1024 * 1024): Generator<string> {
  const fd = openSync(path, 'r');
  try {
    const chunk = Buffer.allocUnsafe(chunkBytes);
    let parts: Buffer[] = []; // the start of a line that continues in the next chunk
    for (;;) {
      const n = readSync(fd, chunk, 0, chunkBytes, null);
      if (n === 0) break;
      let start = 0;
      for (let i = chunk.indexOf(NEWLINE, 0); i !== -1 && i < n; i = chunk.indexOf(NEWLINE, i + 1)) {
        parts.push(chunk.subarray(start, i));
        const line = lineText(parts);
        parts = [];
        if (line) yield line;
        start = i + 1;
      }
      // Copy the rest: the chunk buffer is reused by the next read.
      if (start < n) parts.push(Buffer.from(chunk.subarray(start, n)));
    }
    const last = lineText(parts);
    if (last) yield last;
  } finally {
    closeSync(fd);
  }
}

// Joining the bytes before decoding keeps a character that was split between two chunks intact.
function lineText(parts: Buffer[]): string {
  const text = (parts.length === 1 ? parts[0] : Buffer.concat(parts)).toString('utf8');
  return text.endsWith('\r') ? text.slice(0, -1) : text;
}
