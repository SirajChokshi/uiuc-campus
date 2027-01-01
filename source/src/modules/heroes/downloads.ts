
import { fileCached } from '../../core/progress.ts';
import type { Level } from './budget.ts';

export interface HeroFiles { files: [string, number][]; levels: Record<string, [string, ...number[]]> }
declare const __HERO_FILES__: HeroFiles | null | undefined;

export interface SharedFile { path: string; fetched: boolean }

const table = (): HeroFiles | null => (typeof __HERO_FILES__ === 'object' ? __HERO_FILES__ : null);
const probe = new WeakMap<Level, string>();
const known = new WeakMap<HeroFiles, Map<number, SharedFile>>();

export function noteFiles(levels: Level[], t: HeroFiles | null = table()) {
  if (!t) return;
  const keys = known.get(t) ?? known.set(t, new Map()).get(t)!;
  for (const l of levels) {
    const row = t.levels[l.path];
    if (!row) continue;
    const [own, ...ids] = row;
    probe.set(l, own || l.path);
    const shared = new Map<SharedFile, number>();
    for (const i of ids) {
      const [path, bytes] = t.files[i];
      let k = keys.get(i);
      if (!k) keys.set(i, (k = { path, fetched: false }));
      shared.set(k, bytes / 1e6);
    }
    l.shared = shared;
  }
}

export function fetchedNow(l: Level) {
  l.fetched = true;
  if (l.shared) for (const f of l.shared.keys()) f.fetched = true;
}

export function findCached(list: readonly { levels: Level[] }[], cached: (path: string) => boolean = fileCached) {
  let any = false;
  const seen = new Set<SharedFile>();
  for (const { levels } of list) for (const l of levels) {
    if (l.fetched) continue;
    if (cached(probe.get(l) ?? l.path)) { fetchedNow(l); any = true; continue; }
    if (l.shared) for (const f of l.shared.keys()) if (!f.fetched && !seen.has(f)) {
      seen.add(f);
      if (cached(f.path)) { f.fetched = true; any = true; }
    }
  }
  return any;
}

export class Downloads {
  mb = 0;
  private held = new Map<SharedFile, number>();
  hold(l: Level, by: number) {
    if (l.fetched) return;
    this.mb += by * l.dl;
    if (!l.shared) return;
    for (const [f, v] of l.shared) {
      this.mb -= by * v;
      if (f.fetched) continue;
      const n = (this.held.get(f) ?? 0) + by;
      if (n === by && by > 0) this.mb += v;
      if (n) this.held.set(f, n); else { this.held.delete(f); this.mb -= v; }
    }
  }
}
