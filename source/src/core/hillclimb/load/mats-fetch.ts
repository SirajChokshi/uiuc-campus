
import type { AwayRef } from '../../pack-away.ts';
import type { AheadHost } from './ldnet-ahead.ts';

const GAP = 96 * 1024, RUN = 4 * 1024 * 1024;

export interface Run { pack: number; start: number; end: number; files: Set<number>; rank: number }
export interface Part { run: number; at: number; len: number }
export interface Batch {
  runs: { url: string; start: number; end: number; away?: AwayRef }[];
  part(path: string): Part | undefined;
  land(run: number, buf?: ArrayBuffer | null): void;
  drop(): void;
}

let host: AheadHost | undefined, flying = 0, proven = false;

export function offerBatch(h: AheadHost, done: Promise<void>) {
  host = h; proven = false;
  void done.then(() => { if (host === h) host = undefined; });
}

export const busyWithBatch = (busy: number | null, crowd: number) => (flying > 0 ? crowd : busy ?? (proven ? 0 : null));

export function runsOf(h: AheadHost, paths: Iterable<string>): Run[] {
  const by = new Map<number, { off: number; len: number; rank: number }[]>(), seen = new Set<string>();
  let rank = 0;
  for (const p of paths) {
    if (!Object.hasOwn(h.index, p)) continue;
    const [pack, off, len, codec] = h.index[p], key = `${pack}:${off}`;
    if (!len || codec || seen.has(key) || h.seen(pack, off) || h.carried.has(pack, off)) continue;
    seen.add(key);
    const f = { off, len, rank: rank++ }, l = by.get(pack);
    if (l) l.push(f); else by.set(pack, [f]);
  }
  const runs: Run[] = [];
  for (const [pack, l] of by) {
    l.sort((a, b) => a.off - b.off);
    let r: Run | undefined;
    for (const f of l) {
      if (!r || f.off - r.end > GAP || f.off + f.len - r.start > RUN) runs.push((r = { pack, start: f.off, end: f.off, files: new Set(), rank: f.rank }));
      r.end = Math.max(r.end, f.off + f.len); r.files.add(f.off); r.rank = Math.min(r.rank, f.rank);
    }
  }
  return runs.sort((a, b) => a.rank - b.rank);
}

export function openBatch(paths: Iterable<string>): Batch | null {
  const h = host;
  if (!h?.carried.open) return null;
  const runs = runsOf(h, paths);
  if (!runs.length) return null;
  const lands = runs.map((r): ((buf?: ArrayBuffer) => void) | undefined => h.carried.carry(r.pack, r.start, r.end, [], () => true, r.files));
  flying += runs.length;
  const land = (i: number, buf?: ArrayBuffer | null) => {
    const l = lands[i];
    if (!l) return;
    lands[i] = undefined; flying--;
    if (buf) { proven = true; h.sent(); }
    l(buf ?? undefined);
  };
  return {
    runs: runs.map((r) => { const away = h.away?.(r.pack), run = { url: h.url(r.pack), start: r.start, end: r.end }; return away ? { ...run, away } : run; }),
    part(path) {
      if (!Object.hasOwn(h.index, path)) return undefined;
      const [pack, off, len] = h.index[path], run = runs.findIndex((r) => r.pack === pack && r.files.has(off));
      return run < 0 ? undefined : { run, at: off - runs[run].start, len };
    },
    land,
    drop: () => runs.forEach((_, i) => land(i)),
  };
}
