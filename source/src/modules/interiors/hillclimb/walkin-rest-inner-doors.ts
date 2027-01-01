import type { XZ } from '../../../core/data.ts';
import { markNear } from '../climb/prep-grid.ts';
import { inset, overlaps, rectOf, type Rect } from '../geom.ts';
import type { Cut, Door, Exit, Plan, Wall } from '../plan.ts';

const CLEAR = 0.36 + 0.08 * 0.6;
const JAMB = 0.2;

const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const on = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
const cutAt = (d: Door): Cut | undefined => d.wall.cuts.find((c) => c.y0 < 0.1 && Math.abs((c.t0 + c.t1) / 2 - along(d.wall, d.at)) < 0.03);

function marked(plan: Plan, area: Rect) {
  const out = new Uint8Array(plan.grid.n);
  for (const w of plan.walls) if (overlaps(inset(rectOf([w.a, w.b]), -1), area)) for (const [t0, t1] of plan.solids(w)) markNear(plan.grid, out, on(w, t0), on(w, t1), CLEAR, 1);
  return out;
}

function remark(plan: Plan, area: Rect, before: Uint8Array) {
  const g = plan.grid, now = marked(plan, area), cells = new Set<number>();
  g.forRect(area, (k) => {
    cells.add(k);
    plan.lanes.delete(k);
    if (plan.block[k] === 1 && before[k]) plan.block[k] = 0;
    if (now[k]) plan.block[k] = 1;
  });
  for (const d of plan.doors) {
    if (d.b < 0 || !overlaps(inset(area, -1), { x0: d.at[0], z0: d.at[1], x1: d.at[0], z1: d.at[1] })) continue;
    for (const dir of [1, -1]) for (let s = 0; s <= 0.6 + d.gap; s += g.cell / 2) {
      const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = plan.cellRoom[g.idx(x, z)] ?? -1;
      if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
      for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
        const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
        if (cells.has(k) && (plan.cellRoom[k] === d.a || plan.cellRoom[k] === d.b)) { plan.block[k] = 0; plan.lanes.add(k); }
      }
    }
  }
}

export function slideSideDoors(plan: Plan, exit: Exit, from: number, width: number) {
  const e = exit.door, R = plan.rooms[e.a];
  let moved = 0;
  for (const d of R.doors) {
    if (d === e || d.b < 0 || d.kind !== 'door' || d.gap > 0.01 || !d.wall) continue;
    const w = d.wall, c = cutAt(d), dir = w.dx * e.n[0] + w.dz * e.n[1];
    if (!c || Math.abs(dir) < 0.99 || w.cuts.some((q) => q !== c)) continue;
    const dx = d.at[0] - e.at[0], dz = d.at[1] - e.at[1], deep = dx * e.n[0] + dz * e.n[1];
    if (Math.abs(-dx * e.n[1] + dz * e.n[0]) > 2.5 || deep + d.w / 2 < 0 || deep - d.w / 2 >= from) continue;
    const t = along(w, d.at) + (from + width / 2 - deep) * Math.sign(dir), t0 = t - width / 2, t1 = t + width / 2;
    if (t0 < JAMB - 1e-6 || t1 > w.len - JAMB + 1e-6) continue;
    const other = plan.rooms[d.a === R.i ? d.b : d.a], area = inset(rectOf([w.a, w.b]), -1.2), before = marked(plan, area);
    const was = { t0: c.t0, t1: c.t1, at: d.at, w: d.w }, block = plan.block.slice(), lanes = [...plan.lanes];
    c.t0 = t0; c.t1 = t1; d.at = on(w, t); d.w = width;
    remark(plan, area, before);
    const reach = plan.flood(plan.starts());
    if (plan.nearest(other.spot[0], other.spot[1], 3, (k) => plan.cellRoom[k] === other.i && !!reach[k]) < 0) {
      c.t0 = was.t0; c.t1 = was.t1; d.at = was.at; d.w = was.w;
      plan.block.set(block); plan.lanes.clear();
      for (const k of lanes) plan.lanes.add(k);
      continue;
    }
    plan.reach = reach;
    moved++;
  }
  return moved;
}
