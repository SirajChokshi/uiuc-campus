import { entries, need, type Entry, type EntryFile } from '../../../../core/throughput/entries.ts';
import type { Part } from '../types.ts';

export interface PartFile extends EntryFile<Part> { part?: Part; before?: string; after?: string }

let bundled: Record<string, PartFile> | undefined;
try { bundled = import.meta.glob<PartFile>(['./*.ts', '!./_*.ts'], { eager: true }); } catch {   }
const FOUND = entries(bundled, import.meta.url);

export function addParts(parts: Part[], found: Entry<PartFile>[] = FOUND) {
  const at = (name: string) => parts.findIndex((p) => p.name === name);
  const last = new Map<string, string>();
  for (const [name, file] of found) {
    const part = need(name, file.part ?? file.default, 'a `part` export');
    if (at(part.name) >= 0) continue;
    const b = file.before === undefined ? -1 : at(file.before);
    const a = file.after === undefined ? -1 : at(last.get(file.after) ?? file.after);
    if (b >= 0) parts.splice(b, 0, part);
    else if (a >= 0) { parts.splice(a + 1, 0, part); last.set(file.after!, part.name); } else parts.push(part);
  }
  return parts;
}
