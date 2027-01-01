import type { Library, Lod, Model } from '../library.ts';

type Shelf = { fine: Lod[]; waiting: { m: Model; l: Lod }[]; busy: number; showing: Set<Lod>; evict(l: Lod): void };
export type Ask = [Model, number];

const weight = (l: Lod) => { let n = 0; for (const f of l.files) for (const p of f.pics) n += (p.width || 0) * (p.height || 0); return (n * 5.33) / 1048576; };

export const fineHeld = (lib: Library) => (lib as unknown as Shelf).fine.reduce((s, l) => s + weight(l), 0);

export function coarsen(lib: Library) {
  const S = lib as unknown as Shelf;
  for (const w of S.waiting) w.l.state = 'idle';
  S.waiting = []; S.showing = new Set();
  for (const l of S.fine) S.evict(l);
  S.fine = S.fine.filter((l) => l.state === 'done');
  lib.version++;
}

export function asking(lib: Library, fn: () => void): Ask[] {
  const asks: Ask[] = [], own = Object.hasOwn(lib, 'refine') ? lib.refine : null;
  lib.refine = (m, i) => { asks.push([m, i]); };
  try { fn(); } finally { if (own) lib.refine = own; else delete (lib as Partial<Library>).refine; }
  return asks;
}

export async function refineWithin(lib: Library, asks: Ask[], most: number, next: () => Promise<void>, stop: () => boolean) {
  const S = lib as unknown as Shelf, todo = asks.slice();
  const guess = ([m, i]: Ask) => Math.max(1, weight(m.lods[m.lods.length - 1])) * (i === 0 ? 8 : 3);
  let flying: { l: Lod; w: number }[] = [];
  while (!stop()) {
    flying = flying.filter((q) => q.l.state === 'queued' || q.l.state === 'loading');
    let used = fineHeld(lib) + flying.reduce((s, q) => s + q.w, 0);
    while (todo.length && flying.length < 3) {
      const a = todo.shift()!, l = a[0].lods[a[1]], w = guess(a);
      if (!l || l.state !== 'idle' || used + w > most) continue;
      lib.refine(a[0], a[1]);
      flying.push({ l, w }); used += w;
    }
    if (!flying.length && !todo.length) return;
    await next();
  }
}
