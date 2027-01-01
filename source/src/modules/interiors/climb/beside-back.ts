import type { Kind } from '../kinds.ts';
import type { FloorFit } from './beside-floor.ts';
import { TAKEN, type Seam } from './beside-sheet.ts';

const core = (k: Kind) => k === 'stairs' || k === 'elevator';
const wet = (k: Kind) => k === 'restroom' || k === 'bathroom';
const service = (k: Kind) => k === 'storage' || k === 'mechanical' || k === 'kitchen_pro' || k === 'kitchen';

export function bringBack(F: FloorFit, gone: readonly number[], before: Int32Array, served: (l: number) => boolean, join: (a: number, b: number) => void) {
  const { S } = F, free = new Set(gone.filter((k) => S.lab[k] === TAKEN));
  const lost = (l: number) => {
    const q = F.lots[l];
    return !!q && !!q.src && !q.cells.length && !q.made && !q.walk && !q.foot && !F.hall(l) && !core(q.kind) && q.kind !== 'reserved'
      && !F.lots.some((o) => o !== q && o.cells.length > 0 && o.src === q.src);
  };
  const largest = new Map<number, { cells: number[]; area: number }>();
  for (const g of S.groups((k) => (lost(before[k]) ? before[k] : -1), undefined, free).list) if (g.area > (largest.get(g.l)?.area ?? 0)) largest.set(g.l, g);
  const back = new Set<number>();
  for (const [l, g] of largest) {
    if (g.area < (wet(F.lots[l].kind) ? 5 : 6) || S.widest(g.cells) < 1.8) continue;
    for (const k of g.cells) S.lab[k] = l;
    back.add(l);
  }
  if (!back.size) return;
  F.refresh();
  const old = (s: Seam) => {
    const a = F.lots[s.a].src, b = F.lots[s.b].src;
    return a && b ? a.doors.find((d) => (d.a === a.i ? d.b : d.a) === b.i)?.at : undefined;
  };
  const score = (s: Seam) => {
    const o = back.has(s.a) ? s.b : s.a, k = F.lots[o].kind;
    const pair = wet(F.lots[s.a].kind) && wet(F.lots[s.b].kind) && !old(s) ? 60 : 0;
    return (old(s) ? 40 : 0) - pair + (F.hall(o) ? 30 : F.common(o) ? 20 : 0) + Math.min(s.len, 6) * 0.5 - (wet(k) || core(k) ? 20 : service(k) ? 8 : 0) - (s.len < 1.6 ? 10 : 0);
  };
  const seams = [...S.seams((a, b) => back.has(a) || back.has(b), 0.8).filter((s) => s.len >= 1.3).sort((m, n) => score(n) - score(m)),
    ...S.seams((a, b) => back.has(a) || back.has(b), 0).filter((s) => s.len >= 1).sort((m, n) => score(n) - score(m))];
  for (let moved = true; moved;) {
    moved = false;
    for (const s of seams) {
      if (served(s.a) === served(s.b)) continue;
      const l = served(s.a) ? s.b : s.a;
      if (!back.has(l) || F.lots[served(s.a) ? s.a : s.b].walk) continue;
      F.ways.push(F.door(s, old(s)));
      join(s.a, s.b);
      moved = true;
    }
  }
  for (const l of back) {
    const q = F.lots[l];
    if (served(l)) { q.changed = true; continue; }
    for (const k of q.cells) S.lab[k] = TAKEN;
    q.cells = []; q.area = 0;
  }
}
