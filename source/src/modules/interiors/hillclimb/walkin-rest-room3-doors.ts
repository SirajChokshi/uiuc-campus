import type { XZ } from '../../../core/data.ts';
import { markNear } from '../climb/prep-grid.ts';
import { rectOf, type Rect } from '../geom.ts';
import type { Cut, Door, Exit, Plan, Wall } from '../plan.ts';

const CLEAR = 0.36 + 0.08 * 0.6;
const STILL = new Set(['stairs', 'elevator', 'reserved']);

const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const at = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];
const cutAt = (d: Door): Cut | undefined => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.y0 < 0.1 && Math.abs((c.t0 + c.t1) / 2 - t) < 0.03); };

const around = (w: Wall): Rect => { const b = rectOf([w.a, w.b]); return { x0: b.x0 - 1.2, z0: b.z0 - 1.2, x1: b.x1 + 1.2, z1: b.z1 + 1.2 }; };
function wallsNear(plan: Plan, area: Rect) {
  const fresh = new Uint8Array(plan.grid.n);
  for (const o of plan.walls) {
    const b = rectOf([o.a, o.b]);
    if (b.x1 < area.x0 - 1 || b.x0 > area.x1 + 1 || b.z1 < area.z0 - 1 || b.z0 > area.z1 + 1) continue;
    for (const [t0, t1] of plan.solids(o)) markNear(plan.grid, fresh, at(o, t0), at(o, t1), CLEAR, 1);
  }
  return fresh;
}
function remark(plan: Plan, w: Wall, before: Uint8Array) {
  const g = plan.grid, area = around(w), kept: number[] = [];
  g.forRect(area, (k) => { if (plan.block[k] === 1 && !before[k]) kept.push(k); });
  const near = (p: XZ) => p[0] > area.x0 - 1 && p[0] < area.x1 + 1 && p[1] > area.z0 - 1 && p[1] < area.z1 + 1;
  const inside = (k: number) => { const x = g.cx(k), z = g.cz(k); return x >= area.x0 && x <= area.x1 && z >= area.z0 && z <= area.z1; };
  g.forRect(area, (k) => { if (plan.block[k] === 1) plan.block[k] = 0; plan.lanes.delete(k); });
  const fresh = wallsNear(plan, area);
  g.forRect(area, (k) => { if (fresh[k] && !plan.block[k]) plan.block[k] = 1; });
  for (const d of plan.doors) {
    if (d.b < 0 || !near(d.at)) continue;
    for (const dir of [1, -1]) for (let s = 0; s <= 0.6 + d.gap; s += g.cell / 2) {
      const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = plan.cellRoom[g.idx(x, z)] ?? -1;
      if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
      for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
        const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
        if (k >= 0 && inside(k) && (plan.cellRoom[k] === d.a || plan.cellRoom[k] === d.b)) { plan.block[k] = 0; plan.lanes.add(k); }
      }
    }
  }
  for (const k of kept) if (!plan.lanes.has(k)) plan.block[k] = 1;
}

export function clearPassage(plan: Plan, exit: Exit, deep: number, most = 1.5, stairs = false): number {
  const e = exit.door, R = plan.rooms[e.a];
  let moved = 0;
  for (const d of R.doors) {
    if (d === e || d.b < 0 || d.gap > 0.01 || !d.wall) continue;
    const other = plan.rooms[d.a === R.i ? d.b : d.a], w = d.wall, c = cutAt(d);
    if (!c || (STILL.has(other.kind) && !(stairs && other.kind === 'stairs')) || w.cuts.length > 1) continue;
    const dir = w.dx * e.n[0] + w.dz * e.n[1];
    if (Math.abs(dir) < 0.99) continue;
    const depth = (d.at[0] - e.at[0]) * e.n[0] + (d.at[1] - e.at[1]) * e.n[1], off = Math.abs(-(d.at[0] - e.at[0]) * e.n[1] + (d.at[1] - e.at[1]) * e.n[0]);
    if (off > e.w / 2 + 1 || depth + d.w / 2 < 0 || depth - d.w / 2 >= deep) continue;
    const far = depth + (dir > 0 ? w.len - along(w, d.at) : along(w, d.at)), edge = 0.2;
    const width = Math.min(d.w, d.kind === 'open' ? Math.max(most, 1.8) : Math.max(1.2, Math.min(d.w, most)), far - edge - deep);
    if (width < 1.1) continue;
    const mid = deep + width / 2, t = along(w, d.at) + (mid - depth) * Math.sign(dir);
    const was = { t0: c.t0, t1: c.t1, at: d.at, w: d.w }, block = plan.block.slice(), lanes = [...plan.lanes], before = wallsNear(plan, around(w));
    c.t0 = t - width / 2; c.t1 = t + width / 2; d.at = at(w, t); d.w = width;
    remark(plan, w, before);
    const reach = plan.flood(plan.starts());
    const k = plan.nearest(other.spot[0], other.spot[1], 1.5, (q) => plan.cellRoom[q] === other.i && !!plan.reach[q]);
    if (k >= 0 && !reach[k]) {
      Object.assign(c, { t0: was.t0, t1: was.t1 }); d.at = was.at; d.w = was.w;
      plan.block.set(block); plan.lanes.clear(); for (const q of lanes) plan.lanes.add(q);
      continue;
    }
    plan.reach = reach;
    moved++;
  }
  return moved;
}

export function clearLink(plan: Plan, exit: Exit, deep: number) {
  const e = exit.door, half = e.w / 2 + 2.6;
  for (const l of plan.links) {
    if (l.room !== e.a) continue;
    const dx = l.spot[0] - e.at[0], dz = l.spot[1] - e.at[1], t = dx * e.n[0] + dz * e.n[1], o = -dx * e.n[1] + dz * e.n[0];
    if (t < 0 || t > deep + 1 || Math.abs(o) > half) continue;
    for (const side of o < 0 ? [-1, 1] : [1, -1]) {
      const x = e.at[0] + e.n[0] * t - e.n[1] * half * side, z = e.at[1] + e.n[1] * t + e.n[0] * half * side;
      const k = plan.nearest(x, z, 1.5, (q) => plan.cellRoom[q] === e.a && !!plan.reach[q] && Math.abs(-(plan.grid.cx(q) - e.at[0]) * e.n[1] + (plan.grid.cz(q) - e.at[1]) * e.n[0]) >= half - 0.3);
      if (k < 0) continue;
      l.spot = plan.pt(k); l.at = [l.spot[0], l.spot[1]];
      break;
    }
  }
}
