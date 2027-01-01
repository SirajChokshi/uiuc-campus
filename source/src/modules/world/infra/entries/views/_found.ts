import { entries, need, type Entry, type EntryFile } from '../../../../../core/throughput/entries.ts';
import type { PartView } from '../../view.ts';

export interface ViewFile extends EntryFile<PartView> { view?: PartView; name?: string }

let bundled: Record<string, ViewFile> | undefined;
try { bundled = import.meta.glob<ViewFile>(['./*.ts', '!./_*.ts'], { eager: true }); } catch {   }
const FOUND = entries(bundled, import.meta.url);

export function addViews(views: Record<string, PartView>, found: Entry<ViewFile>[] = FOUND) {
  for (const [file, f] of found) views[f.name ?? file] ??= need(file, f.view ?? f.default, 'a `view` export');
  return views;
}
