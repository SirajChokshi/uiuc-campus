import type { XZ } from '../../../core/data.ts';
import { across, along, onWall } from '../climb/clear-b-body.ts';
import { inset, rectOf } from '../geom.ts';
import type { Cut, Door, Plan, Wall } from '../plan.ts';

const CLEAR = 0.41;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function remark(plan: Plan, walls: Wall[]) {
  const g = plan.grid, box = inset(rectOf(walls.flatMap((w) => [w.a, w.b])), -0.6);
  const near = plan.walls.filter((w) => Math.max(w.a[0], w.b[0]) > box.x0 - 1 && Math.min(w.a[0], w.b[0]) < box.x1 + 1 && Math.max(w.a[1], w.b[1]) > box.z0 - 1 && Math.min(w.a[1], w.b[1]) < box.z1 + 1);
  const spans = near.flatMap((w) => plan.solids(w).map(([a, b]) => ({ w, a, b })));
  const doors = plan.doors.filter((d) => d.b >= 0 && near.includes(d.wall));
  g.forRect(box, (k) => {
    if (plan.cellRoom[k] < 0 || plan.rooms[plan.cellRoom[k]].kind === 'stairs') return;
    const p = plan.pt(k);
    const lane = doors.some((d) => { const u = (p[0] - d.at[0]) * d.n[0] + (p[1] - d.at[1]) * d.n[1], v = -(p[0] - d.at[0]) * d.n[1] + (p[1] - d.at[1]) * d.n[0]; return Math.abs(u) <= 0.65 + d.gap && Math.abs(v) <= 0.25; });
    if (lane) { plan.block[k] = 0; plan.lanes.add(k); return; }
    plan.lanes.delete(k);
    plan.block[k] = spans.some(({ w, a, b }) => { const t = along(w, p); return Math.hypot(across(w, p), t < a ? a - t : t > b ? t - b : 0) < CLEAR; }) ? 1 : 0;
  });
  plan.reach = plan.flood(plan.starts());
}

export function moveDoor(plan: Plan, from: XZ, to: XZ, width?: number): boolean {
  const d = plan.doors.filter((q) => gap(q.at, from) < 0.6 && !q.gap && q.wall).sort((m, n) => gap(m.at, from) - gap(n.at, from))[0];
  if (!d) return false;
  const cut = d.wall.cuts.find((c) => c.y0 < 0.1 && Math.abs((c.t0 + c.t1) / 2 - along(d.wall, d.at)) < 0.05);
  const w = plan.walls.find((q) => !q.gap && ((q.left >= 0) !== (q.right >= 0)) === (d.b < 0) && (d.b >= 0 || Math.max(q.left, q.right) === d.a) && Math.abs(across(q, to)) < 0.1 && along(q, to) > 0 && along(q, to) < q.len);
  if (!cut || !w) return false;
  const half = (width ?? d.w) / 2, t = along(w, to), t0 = t - half, t1 = t + half;
  if (t0 < 0.05 || t1 > w.len - 0.05 || w.cuts.some((c) => c !== cut && c.kind !== 'window' && c.t0 < t1 + 0.1 && c.t1 > t0 - 0.1)) return false;
  const old = d.wall, was: Cut = { ...cut }, prev = { at: d.at, n: d.n, w: d.w, a: d.a, b: d.b }, block = plan.block.slice(), reach = plan.reach, lanes = [...plan.lanes], cuts = w.cuts.slice();
  const gone = plan.windows.filter((q) => q.wall === w && Math.abs(along(w, q.at) - t) < q.w / 2 + half + 0.1);
  old.cuts = old.cuts.filter((c) => c !== cut);
  w.cuts = [...w.cuts.filter((c) => c.kind !== 'window' || c.t1 < t0 - 0.1 || c.t0 > t1 + 0.1), cut];
  cut.t0 = t0; cut.t1 = t1;
  const a = d.b < 0 ? d.a : w.left === d.a || w.left === d.b ? d.a : w.left, b = d.b < 0 ? -1 : w.left === a ? w.right : w.left, s = w.left === a ? 1 : -1;
  const seat = (q: Door, A: number, B: number) => { for (const i of [q.a, q.b]) if (i >= 0) plan.rooms[i].doors = plan.rooms[i].doors.filter((o) => o !== q); q.a = A; q.b = B; for (const i of [A, B]) if (i >= 0) plan.rooms[i].doors.push(q); };
  Object.assign(d, { wall: w, at: onWall(w, t), w: half * 2, n: [-w.dz * s, w.dx * s] });
  if (a !== prev.a || b !== prev.b) seat(d, a, b);
  remark(plan, [old, w]);
  if (plan.rooms.some((r) => r.reached && !plan.reach[plan.grid.idx(r.spot[0], r.spot[1])] && reach[plan.grid.idx(r.spot[0], r.spot[1])])) {
    w.cuts = cuts; if (old !== w) old.cuts.push(cut);
    Object.assign(cut, was); seat(d, prev.a, prev.b); Object.assign(d, prev, { wall: old });
    plan.block.set(block); plan.reach = reach; plan.lanes.clear(); for (const k of lanes) plan.lanes.add(k);
    return false;
  }
  if (gone.length) { plan.windows = plan.windows.filter((q) => !gone.includes(q)); for (const r of plan.rooms) r.windows = r.windows.filter((q) => !gone.includes(q)); }
  const e = plan.exits.find((x) => x.door === d);
  if (e) { e.spot = plan.spotAt(d.at[0] + d.n[0] * 1.5, d.at[1] + d.n[1] * 1.5, 3) ?? e.spot; delete e.land; delete e.look; }
  return true;
}
