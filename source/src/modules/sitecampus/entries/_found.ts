import { entries, need, type Entry, type EntryFile } from '../../../core/throughput/entries.ts';
import type { CampusSite } from '../apply.ts';

type SiteFile = EntryFile<CampusSite | CampusSite[]>;

let bundled: Record<string, SiteFile> | undefined;
try { bundled = import.meta.glob<SiteFile>(['./*.ts', '!./_*.ts'], { eager: true }); } catch {   }
const FOUND = entries(bundled, import.meta.url);

export function addSites(sites: CampusSite[], found: Entry<SiteFile>[] = FOUND) {
  for (const [name, file] of found) for (const s of [need(name, file.default)].flat()) if (!sites.some((o) => o.key === s.key)) sites.push(s);
  return sites;
}
