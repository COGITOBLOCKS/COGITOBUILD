// Where a chain keeps its blocks.
//
// The chain needs only the tip block and small indexes in memory. Full blocks are large (each
// ML-DSA-87 signature is 4,627 bytes), so a node keeps them on disk (src/node/block-file.ts).
// Tests, tools and browsers use the in-memory store here.
import type { Block } from './chain.ts';
import type { Tx } from './tx.ts';

export interface BlockStore {
  /** Save the next block. Must be durable when it returns. If it throws, nothing may have been stored. */
  append(block: Block): void;
  block(height: number): Block | undefined;
  tx(height: number, index: number): Tx | undefined;
  timestamp(height: number): number | undefined;
}

export class MemoryBlocks implements BlockStore {
  readonly list: Block[] = [];
  append(block: Block): void {
    this.list.push(block);
  }
  block(height: number): Block | undefined {
    return this.list[height - 1];
  }
  tx(height: number, index: number): Tx | undefined {
    return this.list[height - 1]?.txs[index];
  }
  timestamp(height: number): number | undefined {
    return this.list[height - 1]?.timestamp;
  }
}

/** For tools that replay a chain once and never look back at a block. */
export const DISCARD_BLOCKS: BlockStore = { append() {}, block: () => undefined, tx: () => undefined, timestamp: () => undefined };
