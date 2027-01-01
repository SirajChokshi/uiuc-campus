import type { XZ } from '../../../core/data.ts';
import { inset, rectOf, segDist } from '../geom.ts';
import { HALF, type Cut, type Door, type Plan, type Wall } from '../plan.ts';

const CLEAR = 0.36 + HALF * 0.6;
const along = (w: Wall, p: XZ) => (p[0] - w.a[0]) * w.dx + (p[1] - w.a[1]) * w.dz;
const off = (w: Wall, p: XZ) => Math.abs(-(p[0] - w.a[0]) * w.dz + (p[1] - w.a[1]) * w.dx);
const on = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];

export const doorNear = (plan: Plan, p: XZ, most = 0.6) => plan.doors.filter((d) => d.b >= 0 && Math.hypot(d.at[0] - p[0], d.at[1] - p[1]) < most).sort((a, b) => Math.hypot(a.at[0] - p[0], a.at[1] - p[1]) - Math.hypot(b.at[0] - p[0], b.at[1] - p[1]))[0] as Door | undefined;
const cutAt = (d: Door): Cut | undefined => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.y0 < 0.1 && t > c.t0 && t < c.t1); };
export const wallThrough = (plan: Plan, p: XZ) => plan.walls.find((w) => w.left >= 0 && w.right >= 0 && !w.gap && off(w, p) < 0.15 && along(w, p) > 0 && along(w, p) < w.len);

export function openUp(plan: Plan, d: Door) {
  const c = cutAt(d);
  if (!c) return false;
  c.kind = d.kind = 'open';
  c.y1 = d.h = Math.min(plan.height, plan.rooms[d.a].h, plan.rooms[d.b].h);
  return true;
}

export function moveDoor(plan: Plan, d: Door, to: XZ, width: number, into: number) {
  const c = cutAt(d), w = wallThrough(plan, to);
  if (!c || !w || d.gap || (w.left !== into && w.right !== into)) return false;
  const t = along(w, to), t0 = t - width / 2, t1 = t + width / 2;
  if (t0 < 0.1 || t1 > w.len - 0.1 || w.cuts.some((q) => q !== c && q.t0 < t1 + 0.1 && q.t1 > t0 - 0.1)) return false;
  const g = plan.grid, was = { block: plan.block.slice(), reach: plan.reach, lanes: [...plan.lanes], doors: plan.doors, rooms: plan.rooms.map((r) => r.doors), a: d.wall.cuts, b: w.cuts };
  const A = on(d.wall, c.t0), B = on(d.wall, c.t1);
  d.wall.cuts = d.wall.cuts.filter((q) => q !== c);
  g.forRect(inset(rectOf([A, B]), -CLEAR), (k) => { if (plan.cellRoom[k] >= 0 && segDist(g.cx(k), g.cz(k), A, B).d < CLEAR) { plan.block[k] = 1; plan.lanes.delete(k); } });
  const sg = w.left === into ? 1 : -1, h = Math.min(c.y1, plan.height, plan.rooms[w.left].h, plan.rooms[w.right].h);
  w.cuts = [...w.cuts, { t0, t1, y0: 0, y1: h, kind: 'door' }];
  const n: Door = { at: on(w, t), n: [-w.dz * sg, w.dx * sg], w: width, h, kind: 'door', a: into, b: sg > 0 ? w.right : w.left, wall: w, gap: 0 };
  plan.doors = [...plan.doors.filter((q) => q !== d), n];
  for (const i of new Set([d.a, d.b, n.a, n.b])) plan.rooms[i].doors = [...plan.rooms[i].doors.filter((q) => q !== d), ...(i === n.a || i === n.b ? [n] : [])];
  for (const dir of [1, -1]) for (let s = 0; s <= 1; s += g.cell / 2) {
    const x = n.at[0] + n.n[0] * s * dir, z = n.at[1] + n.n[1] * s * dir, r = plan.cellRoom[g.idx(x, z)] ?? -1;
    if (s > 0.3 && r !== n.a && r !== n.b) break;
    for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
      const k = g.idx(x - n.n[1] * o, z + n.n[0] * o);
      if (k >= 0 && (plan.cellRoom[k] === n.a || plan.cellRoom[k] === n.b)) { plan.block[k] = 0; plan.lanes.add(k); }
    }
  }
  const reach = plan.flood(plan.starts());
  let lost = 0;
  for (let k = 0; k < g.n; k++) if (was.reach[k] && !reach[k] && !plan.block[k]) lost++;
  if (lost * g.cell * g.cell > 1 || !plan.starts().every((k) => plan.free(k))) {
    plan.block.set(was.block); plan.lanes.clear(); for (const k of was.lanes) plan.lanes.add(k);
    plan.doors = was.doors; plan.rooms.forEach((r, i) => { r.doors = was.rooms[i]; });
    d.wall.cuts = was.a; w.cuts = was.b;
    return false;
  }
  plan.reach = reach;
  for (const i of [d.a, d.b]) {
    const r = plan.rooms[i];
    if (!reach[g.idx(...r.spot)]) r.spot = plan.spotNear(r.spot[0], r.spot[1], i, 4) ?? r.spot;
  }
  for (const x of plan.exits) if (!reach[g.idx(...x.spot)] && was.reach[g.idx(...x.spot)]) x.spot = plan.spotNear(x.spot[0], x.spot[1], -1, 3) ?? x.spot;
  return true;
}
