// Rebuild a saved chain that has missing or unreadable blocks, from its own good blocks plus another
// node's copy. Every block is replayed with the chain's own rules; blocks from the other node get the
// full check (validator signature and state root), so a dishonest peer cannot slip anything in.
import { existsSync, renameSync, rmSync } from 'node:fs';
import { Chain, genesisHash, type Block, type Genesis } from '../core/chain.ts';
import { BlockFile, NO_FLUSH, PackedBlockFile, salvage } from './block-file.ts';

export interface RepairResult {
  height: number;
  /** Heights that came from the other node. */
  fetched: number;
  /** Lines of the old file that could not be used. */
  skipped: number;
  /** Where the old file is now. */
  backup: string;
}

/** `fetchFrom(height)` returns blocks from that height upwards ([] when there are no more). */
export async function repairChain(
  genesis: Genesis,
  file: string,
  fetchFrom: ((height: number) => Promise<Block[]>) | null,
  note: (message: string) => void = () => {},
): Promise<RepairResult> {
  const rebuilt = `${file}.repairing`;
  if (existsSync(rebuilt)) rmSync(rebuilt); // left by an earlier attempt of this tool
  // One flush at the end is enough here: the original file is kept until then.
  const out = file.endsWith('.cog') ? new PackedBlockFile(rebuilt, NO_FLUSH) : new BlockFile(rebuilt, NO_FLUSH);
  let fetched = 0;
  let skipped = 0;
  try {
    for (const _ of out.load());
    const chain = new Chain(genesis, out);
    /** Fetch blocks until `until` is reached, or to the other node's tip. */
    const fill = async (until: number) => {
      while (chain.height < until) {
        const blocks = fetchFrom ? await fetchFrom(chain.height + 1) : [];
        if (!blocks.length) return;
        for (const b of blocks) {
          if (chain.height >= until) return;
          chain.applyBlock(b, Date.now(), { atomic: false });
          fetched++;
        }
      }
    };
    for (const text of salvage(file)) {
      let b: Block;
      try {
        b = JSON.parse(text) as Block;
      } catch {
        skipped++;
        continue;
      }
      if (!Number.isSafeInteger(b?.height) || b.height <= chain.height) {
        skipped++;
        continue;
      }
      if (b.height > chain.height + 1) {
        const first = chain.height + 1;
        note(`blocks ${first} to ${b.height - 1} are missing here`);
        await fill(b.height - 1);
        if (chain.height !== b.height - 1) throw new Error(`block ${chain.height + 1} is missing here and ${fetchFrom ? 'the other node does not have it either' : 'no other node was given (--from)'}`);
      }
      chain.applyBlock(b, Date.now(), { atomic: false, trusted: b.height % 1000 !== 0 });
    }
    await fill(Infinity); // blocks this node lost from the end, which others may already have
    if (!chain.height) throw new Error('no usable blocks found');
    if (chain.stateRoot() !== chain.tip!.stateRoot) throw new Error('the rebuilt state does not match the last block');
    out.flush();
    out.close();
    const backup = `${file}.before-repair-${new Date().toISOString().replace(/[:.]/g, '-')}`;
    renameSync(file, backup);
    renameSync(rebuilt, file);
    return { height: chain.height, fetched, skipped, backup };
  } catch (e) {
    try {
      out.close();
    } catch {}
    throw e;
  }
}

/** Read blocks from another node, after checking it is on the same chain. */
export async function peerSource(url: string, genesis: Genesis): Promise<(height: number) => Promise<Block[]>> {
  const base = url.replace(/\/+$/, '');
  const get = async (path: string) => {
    let res = await fetch(base + path, { signal: AbortSignal.timeout(60_000) });
    while (res.status === 429) {
      // The other node limits downloads: wait as long as it asks.
      await new Promise((r) => setTimeout(r, 1000 * Math.min(60, Number(res.headers.get('retry-after')) || 5)));
      res = await fetch(base + path, { signal: AbortSignal.timeout(60_000) });
    }
    if (!res.ok) throw new Error(`${base}${path} answered ${res.status}`);
    return res.json();
  };
  if (genesisHash((await get('/api/genesis')) as Genesis) !== genesisHash(genesis)) throw new Error(`${base} is on a different chain (its genesis does not match)`);
  return async (height) => (await get(`/api/blocks/from/${height}?limit=100`)) as Block[];
}
