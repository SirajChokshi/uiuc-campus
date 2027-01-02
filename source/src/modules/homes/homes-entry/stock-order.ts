import { nextRun, runsOf, type Run, type Shelf } from '../../../core/seamless/tripready-stash.ts';
import { inOrder } from './file-order.ts';

export const LARGE = 2e6;

export function nextStock(shelf: Shelf, files: readonly string[], most: number, skip: ReadonlySet<string>, lanes: number, ranks?: ReadonlyMap<string, number>, smallFirst = true): Run {
  const left = files.filter((f) => !skip.has(f) && !shelf.cached(f) && shelf.spot(f));
  const small = smallFirst ? left.filter((f) => shelf.size(f) < LARGE) : left;
  const from = small.length ? small : left;
  if (!from.length) return { files: [], bytes: 0 };
  if (!ranks?.size) return nextRun(shelf, from, most, skip, lanes);
  const runs = runsOf(shelf, from, Infinity), of = new Map<string, (typeof runs)[number]>();
  for (const r of runs) for (const f of r.files) of.set(f, r);
  const packs = new Set<number>(), out: Run = { files: [], bytes: 0 }, sorted = inOrder(from, ranks);
  for (const f of sorted) {
    const r = of.get(f)!;
    if (packs.has(r.pack)) continue;
    const room = most - out.bytes;
    if (out.files.length && shelf.size(f) > room) break;
    const top = Math.floor(ranks.get(f) ?? 1e6);
    let got: Run = { files: [], bytes: 0 }, best = -1;
    for (const c of sorted) {
      if (of.get(c) !== r || Math.floor(ranks.get(c) ?? 1e6) !== top || (out.files.length && shelf.size(c) > room)) continue;
      const x = around(shelf, r.files, r.files.indexOf(c), room, ranks);
      let n = 0;
      for (const q of x.files) if (Math.floor(ranks.get(q) ?? 1e6) === top) n += shelf.size(q);
      if (n > best) { best = n; got = x; }
    }
    out.files.push(...got.files); out.bytes += got.bytes;
    packs.add(r.pack);
    if (packs.size >= lanes) break;
  }
  return out;
}

function around(shelf: Shelf, files: readonly string[], at: number, room: number, ranks: ReadonlyMap<string, number>): Run {
  let lo = at, hi = at, bytes = shelf.size(files[at]);
  const of = (f: string | undefined) => (f === undefined ? Infinity : ranks.get(f) ?? 1e6);
  for (;;) {
    const a = of(files[lo - 1]), b = of(files[hi + 1]);
    const next = a <= b ? files[lo - 1] : files[hi + 1];
    if (next === undefined || bytes + shelf.size(next) > room) break;
    if (a <= b) lo--; else hi++;
    bytes += shelf.size(next);
  }
  return { files: files.slice(lo, hi + 1), bytes };
}
