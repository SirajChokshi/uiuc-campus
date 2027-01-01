import { entries, need, type EntryFile } from '../../../core/throughput/entries.ts';
import type { Item } from '../furnish.ts';
import type { Mesher } from '../mesher.ts';
import type { Decal } from '../models.ts';

export type Maker = (M: Mesher, it: Item, detail: boolean, decal: Decal) => boolean;

function found() {
  let bundled: Record<string, EntryFile<Maker>> | undefined;
  try { bundled = import.meta.glob<EntryFile<Maker>>(['./*.ts', '!./_*.ts'], { eager: true }); } catch {   }
  return entries(bundled, import.meta.url);
}

let makers: Maker[] | undefined;

export function madeByEntry(M: Mesher, it: Item, detail: boolean, decal: Decal): boolean {
  makers ??= found().map(([name, file]) => need(name, file.default));
  for (let i = 0; i < makers.length; i++) if (makers[i](M, it, detail, decal)) return true;
  return false;
}
