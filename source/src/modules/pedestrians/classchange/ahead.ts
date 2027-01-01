import type { WEdge, WNode } from '../network.ts';
import { onward, type Field } from '../reactions/route.ts';
import { segT, type Sample } from '../util.ts';

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const BACK = -0.3;

export interface Passing { x: number; z: number; d: number }

export function costAhead(f: Field, e: WEdge, dir: number, s: number) {
  if (e === f.edge) return (f.s - s) * dir >= 0 ? Math.abs(f.s - s) : Infinity;
  return dir > 0 ? e.len - s + (f.cost.get(e.b) ?? Infinity) : s + (f.cost.get(e.a) ?? Infinity);
}

const off = (p: Passing, ax: number, az: number, bx: number, bz: number) => {
  const t = segT(p.x, p.z, ax, az, bx, bz);
  p.d = Math.min(p.d, Math.hypot(ax + (bx - ax) * t - p.x, az + (bz - az) * t - p.z));
};

function against(e: WEdge, n: WNode, hx: number, hz: number) {
  e.line.sample(e.a === n ? Math.min(4, e.len) : Math.max(0, e.len - 4), q);
  const dx = q.x - n.x, dz = q.z - n.z;
  return (dx * hx + dz * hz) / (Math.hypot(dx, dz) || 1) < BACK;
}

export function onwardCost(f: Field, e: WEdge, dir: number, s: number, soon = 14, by?: Passing, hx = 0, hz = 0, committed: WEdge | null = null) {
  if (e === f.edge) {
    const c = costAhead(f, e, dir, s);
    if (by && c < Infinity) { e.line.sample(s, q); const x = q.x, z = q.z; e.line.sample(f.s, q); off(by, x, z, q.x, q.z); }
    return c;
  }
  const ahead = costAhead(f, e, dir, s);
  if (!(ahead < Infinity) || (dir > 0 ? ahead > costAhead(f, e, -1, s) : ahead >= costAhead(f, e, 1, s))) return Infinity;
  if (e.corridor && !e.clipped && (dir > 0 ? e.corridor.to < e.len : e.corridor.from > 0)) return Infinity;
  e.line.sample(s, q);
  const px = q.dx * dir, pz = q.dz * dir;
  let n = dir > 0 ? e.b : e.a, cur = e, gone = dir > 0 ? e.len - s : s;
  if (by) off(by, q.x, q.z, n.x, n.z);
  const reach = by ? 45 : soon;
  for (let i = 0; i < 12 && gone < reach; i++) {
    let next: WEdge | null = null, best = Infinity;
    for (const o of n.edges) { if (o === cur) continue; const k = onward(f, n, o); if (k < best) { best = k; next = o; } }
    if (!next || next.corridor?.shut) { if (gone < soon) return Infinity; break; }
    if (i === 0 && committed && committed !== next && gone < 4) return Infinity;
    if (gone < soon) for (const o of n.edges) {
      if (o === cur || (o !== next && onward(f, n, o) >= best + 8)) continue;
      if (against(o, n, px, pz) || against(o, n, hx, hz)) return Infinity;
    }
    if (next === f.edge) { if (by) { f.edge.line.sample(f.s, q); off(by, n.x, n.z, q.x, q.z); } break; }
    const to = next.a === n ? next.b : next.a;
    if (by) off(by, n.x, n.z, to.x, to.z);
    gone += next.len; cur = next; n = to;
  }
  return ahead;
}
