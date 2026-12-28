// Opens the saved chain in a data folder, in whichever of its three forms it has.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BlockFile, PackedBlockFile, type DiskIo } from './block-file.ts';
import { SlimBlockFile } from './slim-file.ts';

export const FORMS = { plain: 'blocks.jsonl', packed: 'blocks.cog', slim: 'blocks.slim' } as const;
export type Form = keyof typeof FORMS;

/** Which form the folder has ('plain' if it has no chain yet). */
export function chainForm(dataDir: string): Form {
  const found = (Object.keys(FORMS) as Form[]).filter((f) => existsSync(join(dataDir, FORMS[f])));
  if (found.length > 1) throw new Error(`${dataDir} has ${found.map((f) => FORMS[f]).join(' and ')}. Move away the one you do not want, then start again.`);
  return found[0] ?? 'plain';
}

export function openForm(dataDir: string, form: Form, io?: DiskIo, suffix = ''): BlockFile {
  const path = join(dataDir, FORMS[form] + suffix);
  return form === 'slim' ? new SlimBlockFile(path, join(dataDir, `signatures${suffix}`), io) : form === 'packed' ? new PackedBlockFile(path, io) : new BlockFile(path, io);
}

export const openBlockFile = (dataDir: string, io?: DiskIo): BlockFile => openForm(dataDir, chainForm(dataDir), io);
