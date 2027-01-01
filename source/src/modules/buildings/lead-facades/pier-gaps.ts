
import { union } from '../carve.ts';
import { panesOn } from '../fixes/clearance.ts';
import type { MeshBuf } from '../mesh.ts';
import type { Model, Run, Wall } from '../model.ts';
import { takenOn } from '../named.ts';
import { MODE, type Win } from '../style.ts';

type Span = [number, number];
interface Pane { s0: number; s1: number; y0: number; y1: number }

const SLIDE = 4, APART = 1.2;

const separate = (w: Win) => !((w.mode === MODE.curtain || w.mode === MODE.ribbon || w.mode === MODE.parking) && w.lift !== -2);
const lap = (a: number, b: number, c: number, d: number) => Math.min(b, d) - Math.max(a, c);

const cache = new WeakMap<Wall, Pane[]>();
function panes(m: Model, mi: number, w: Wall): Pane[] {
  let l = cache.get(w);
  if (!l) cache.set(w, (l = panesOn(m, mi, w, separate)));
  return l;
}

interface Member extends Pane { d: number; draw(y: number, top: number): void }

function even(list: Pane[], r: Run) {
  const L = r.s1 - r.s0, cnt = Math.max(2, Math.round(L / 6));
  return list.every((p) => {
    const s = (p.s0 + p.s1) / 2, i = Math.round(((s - r.s0) / L) * cnt);
    return Math.abs(s - Math.min(r.s1 - 0.4, Math.max(r.s0 + 0.4, r.s0 + (L * i) / cnt))) < 1e-3;
  });
}

export function clearOfPanes<T extends Member>(m: Model, mi: number, w: Wall, r: Run, list: T[], buf: MeshBuf): T[] {
  if (!list.length || w.arc) return list;
  const q = m.masses[mi], u0 = q.y0 + (w.style.ground?.h ?? 0), one = list[0], hw = (one.s1 - one.s0) / 2;
  const all = panes(m, mi, w).filter((p) => p.s1 > r.s0 && p.s0 < r.s1 && p.y1 > Math.max(one.y0, r.hide) + 0.3 && p.y0 < one.y1 - 0.3);
  const crosses = (p: Pane, s: number, k = hw * 0.5) => lap(p.s0, p.s1, s - hw, s + hw) > k;
  const mid = (k: Pane) => (k.s0 + k.s1) / 2;
  if (!list.some((k) => all.some((p) => crosses(p, mid(k))))) return list;
  const loose = Math.abs(hw - 0.3) < 1e-3 || (Math.abs(hw - 0.4) < 1e-3 && (!w.style.floors || even(list, r)));
  if (!loose) return list.flatMap((k) => {
    const s = mid(k);
    if (all.some((p) => p.y1 > u0 + 0.01 && crosses(p, s, hw))) return [];
    return [q.grounded && k.y0 < u0 && all.some((p) => p.y1 <= u0 + 0.01 && crosses(p, s, hw)) ? { ...k, y0: u0 } : k];
  });
  const blocks: Span[] = union(all.map((p): Span => [p.s0 - hw - 0.02, p.s1 + hw + 0.02]));
  const kept: Span[] = [...w.taken, ...takenOn(m.cover, w.e).map((k): Span => [k.a, k.b]), ...(w.fit?.cuts ?? []).filter((c) => !c.coat).map((c): Span => [c.s0, c.s1])];
  const doors = (m.doors ?? []).filter((o) => o.wall === w);
  const placed = list.map(mid).filter((s) => !all.some((p) => crosses(p, s)));
  const free = (s: number) => s >= r.s0 + hw - 1e-6 && s <= r.s1 - hw + 1e-6 && !blocks.some(([a, b]) => s > a + 1e-6 && s < b - 1e-6)
    && !doors.some((o) => Math.abs(o.s - s) < o.span / 2 + 1) && !kept.some(([a, b]) => lap(a, b, s - hw, s + hw) > 0) && !placed.some((t) => Math.abs(t - s) < APART);
  const e = w.e;
  return list.flatMap((k) => {
    const s = mid(k);
    if (!all.some((p) => crosses(p, s))) return [k];
    let best: number | undefined;
    for (const [a, b] of blocks) for (const t of [a, b]) if (Math.abs(t - s) <= SLIDE && free(t) && (best === undefined || Math.abs(t - s) < Math.abs(best - s))) best = t;
    if (best === undefined) return [];
    placed.push(best);
    const by = best - s;
    const draw = (y: number, top: number) => {
      const from = buf.nv;
      k.draw(y, top);
      for (let i = from * 10; i < buf.nv * 10; i += 10) { buf.f[i] += e.tx * by; buf.f[i + 2] += e.tz * by; }
    };
    return [{ ...k, s0: k.s0 + by, s1: k.s1 + by, draw }];
  });
}
