import type { XZ } from '../../../core/data.ts';
import { markNear } from '../climb/prep-grid.ts';
import { clamp, rectOf, type Rect } from '../geom.ts';
import { HALF, type Cut, type Door, type Plan, type Wall } from '../plan.ts';

const CLEAR = 0.36 + HALF * 0.6;
const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const on = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
const cutAt = (d: Door): Cut | undefined => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.kind === d.kind && t > c.t0 && t < c.t1); };

function remark(plan: Plan, box: Rect) {
  const g = plan.grid, R = 1;
  const b = { x0: box.x0 - R, z0: box.z0 - R, x1: box.x1 + R, z1: box.z1 + R };
  g.forRect(b, (k) => { if (plan.block[k] === 1) plan.block[k] = 0; plan.lanes.delete(k); });
  const near = (a: XZ, c: XZ) => Math.max(a[0], c[0]) > b.x0 - 1 && Math.min(a[0], c[0]) < b.x1 + 1 && Math.max(a[1], c[1]) > b.z0 - 1 && Math.min(a[1], c[1]) < b.z1 + 1;
  for (const w of plan.walls) if (near(w.a, w.b)) for (const [t0, t1] of plan.solids(w)) markNear(g, plan.block, on(w, t0), on(w, t1), CLEAR, 1);
  for (const d of plan.doors) {
    if (d.b < 0 || !near(d.at, d.at)) continue;
    for (const dir of [1, -1]) for (let s = 0; s <= 0.6 + d.gap; s += g.cell / 2) {
      const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = plan.cellRoom[g.idx(x, z)] ?? -1;
      if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
      for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
        const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
        if (k >= 0 && (plan.cellRoom[k] === d.a || plan.cellRoom[k] === d.b)) { plan.block[k] = 0; plan.lanes.add(k); }
      }
    }
  }
  for (const k of plan.starts()) if (k >= 0) plan.block[k] = 0;
  plan.reach = plan.flood(plan.starts());
}

export function slide(plan: Plan, d: Door, to: XZ, width = d.w): boolean {
  const w = d.wall, c = cutAt(d);
  if (!c || d.gap || w.len < width + 0.2) return false;
  const t = clamp(along(w, to), width / 2 + 0.12, w.len - width / 2 - 0.12), t0 = t - width / 2, t1 = t + width / 2;
  const hit = w.cuts.filter((k) => k !== c && k.t0 < t1 + 0.1 && k.t1 > t0 - 0.1);
  if (hit.some((k) => k.kind !== 'window')) return false;
  const was = d.at, box = rectOf([on(w, Math.min(c.t0, t0)), on(w, Math.max(c.t1, t1))]);
  if (hit.length) {
    w.cuts = w.cuts.filter((k) => !hit.includes(k));
    const gone = (q: Door) => q.wall === w && hit.some((k) => along(w, q.at) > k.t0 - 0.01 && along(w, q.at) < k.t1 + 0.01);
    plan.windows = plan.windows.filter((q) => !gone(q));
    for (const r of plan.rooms) if (r.windows.some(gone)) r.windows = r.windows.filter((q) => !gone(q));
  }
  c.t0 = t0; c.t1 = t1; d.at = on(w, t); d.w = width;
  remark(plan, box);
  const e = plan.exits.find((x) => x.door === d);
  if (e) {
    const p: XZ = [e.spot[0] + d.at[0] - was[0], e.spot[1] + d.at[1] - was[1]];
    const k = plan.nearest(p[0], p[1], 2, (q) => plan.free(q) && !!plan.reach[q] && plan.cellRoom[q] === d.a);
    if (k >= 0) e.spot = plan.pt(k);
  }
  return true;
}

export function doorNear(plan: Plan, p: XZ, within = 1): Door | undefined {
  let best: Door | undefined, low = within;
  for (const d of plan.doors) { if (d.b < 0) continue; const g = Math.hypot(d.at[0] - p[0], d.at[1] - p[1]); if (g < low) { low = g; best = d; } }
  return best;
}
