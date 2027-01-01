import type { FinSpec } from '../../../core/data.ts';
import { outside, union } from '../carve.ts';
import { SURF, type MeshBuf, type Surf } from '../mesh.ts';
import { compass, type Door, type Mass, type Model, type Wall } from '../model.ts';
import { MODE, material, num } from '../style.ts';

import { fact } from './toolkit-table.ts';

export function finsOn(m: Model, q: Mass, w: Wall): FinSpec | undefined {
  let best: FinSpec | undefined;
  const all = fact(m.b, 'fins');
  for (const f of Array.isArray(all) ? all : []) {
    if (!f || typeof f !== 'object') continue;
    if (typeof f.part === 'number' ? f.part !== q.part : !w.style.feat.has('fins')) continue;
    if (f.side === undefined || f.side === 'all') { best = f; continue; }
    const d = typeof f.side === 'string' ? compass(f.side) : undefined;
    if (d && w.e.nx * d[0] + w.e.nz * d[1] > 0.6) best = f;
  }
  return best;
}

export function drawFins(b: MeshBuf, m: Model, q: Mass, w: Wall, f: FinSpec, n: number, bw: number, a: number, y0: number, y1: number, doors: Door[], mid: boolean) {
  const every = f.every === 0 ? 0 : Math.round(num(f.every, 1, 20) ?? 1);
  if (!every) return;
  const st = w.style, cont = st.win.mode === MODE.ribbon || st.win.mode === MODE.curtain;
  const like: Surf = cont && !st.trimGiven ? { c: st.win.frame, s: SURF.metal } : st.trim;
  const surf = f.material || f.color ? material(f.material, f.color, like) : like;
  const per = Math.round(num(f.perBay, 1, 4) ?? 1), step = (bw * every) / per, count = Math.floor((n * per) / every + 1e-6);
  const half = (num(f.width, 0.04, 1.5) ?? 0.18) / 2, depth = num(f.depth, 0.05, 2) ?? 0.35;
  const span = Array.isArray(f.heights) && Number.isFinite(f.heights[0]) && Number.isFinite(f.heights[1]) ? [m.base + Math.min(...f.heights), Math.min(q.y1 + 1, m.base + Math.max(...f.heights))] : [Math.max(y0, st.ground ? y0 : q.y0 + st.plinthH), Math.min(q.y1, y1)];
  if (span[1] - span[0] < 0.5) return;
  const skip = mid && step < 2 ? 2 : 1;
  b.paint(surf);
  for (let i = 0; i <= count; i += skip) {
    const s = a + i * step;
    const stops = [...doors.filter((o) => o.wall === w && Math.abs(o.s - s) < Math.max(o.w / 2 + 0.4, o.shade ? (o.shade.s1 - o.shade.s0) / 2 : 0)).map((o): [number, number] => [o.ground - 5, o.ground + o.rise + o.h + 0.8]), ...(w.fit?.cuts ?? []).filter((c) => (!c.coat || c.blank) && c.s0 < s && c.s1 > s).map((c): [number, number] => [c.y0, c.y1])];
    for (const [lo, hi] of outside(span[0], span[1], stops.length ? union(stops) : [])) if (hi - lo > 0.4) b.relief(w.e, s - half, s + half, lo, hi, depth);
  }
}
