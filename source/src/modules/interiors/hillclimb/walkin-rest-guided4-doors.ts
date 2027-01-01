import type { XZ } from '../../../core/data.ts';
import { along, onWall } from '../climb/clear-b-body.ts';
import { clamp, inRect, rectOf, segDist, type Rect } from '../geom.ts';
import type { Cut, Door, Plan, Wall } from '../plan.ts';

const CLEAR = 0.36 + 0.08 * 0.6;
const JAMB = 0.15;

const cutFor = (d: Door): Cut | undefined => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.y0 < 0.1 && t >= c.t0 - 0.01 && t <= c.t1 + 0.01); };

export function fitsOn(W: Wall, t: number, w: number, but?: Cut) {
  return t - w / 2 >= JAMB - 1e-6 && t + w / 2 <= W.len - JAMB + 1e-6 && !W.cuts.some((c) => c !== but && c.t0 < t + w / 2 + 0.1 && c.t1 > t - w / 2 - 0.1);
}

function remark(plan: Plan, box: Rect, stairs: Rect[]) {
  const g = plan.grid, zone = { x0: box.x0 - 1.2, z0: box.z0 - 1.2, x1: box.x1 + 1.2, z1: box.z1 + 1.2 };
  const walls = plan.walls.filter((w) => Math.max(w.a[0], w.b[0]) > zone.x0 - 1 && Math.min(w.a[0], w.b[0]) < zone.x1 + 1 && Math.max(w.a[1], w.b[1]) > zone.z0 - 1 && Math.min(w.a[1], w.b[1]) < zone.z1 + 1);
  const spans = walls.flatMap((w) => plan.solids(w).map(([a, b]): [XZ, XZ] => [onWall(w, a), onWall(w, b)]));
  g.forRect(zone, (k) => {
    const x = g.cx(k), z = g.cz(k);
    if (plan.cellRoom[k] < 0 || stairs.some((r) => inRect(r, x, z))) return;
    plan.lanes.delete(k);
    plan.block[k] = spans.some(([a, b]) => segDist(x, z, a, b).d < CLEAR) ? 1 : 0;
  });
  for (const d of plan.doors) {
    if (d.b < 0 || !inRect(zone, d.at[0], d.at[1], 1.5)) continue;
    for (const dir of [1, -1]) for (let s = 0; s <= 0.6 + d.gap; s += g.cell / 2) {
      const x = d.at[0] + d.n[0] * s * dir, z = d.at[1] + d.n[1] * s * dir, c = plan.cellRoom[g.idx(x, z)] ?? -1;
      if (s > d.gap + 0.3 && c !== d.a && c !== d.b) break;
      for (let o = -0.2; o <= 0.21; o += g.cell / 2) {
        const k = g.idx(x - d.n[1] * o, z + d.n[0] * o);
        if (k >= 0 && (plan.cellRoom[k] === d.a || plan.cellRoom[k] === d.b) && !stairs.some((r) => inRect(r, g.cx(k), g.cz(k)))) { plan.block[k] = 0; plan.lanes.add(k); }
      }
    }
  }
}

export function moveDoor(plan: Plan, d: Door, W: Wall, t: number, w = d.w, stairs: Rect[] = []): boolean {
  const c = cutFor(d);
  if (!c || d.gap || W.gap || !fitsOn(W, t, w, c)) return false;
  const was = d.at, old = d.wall;
  if (W !== old) {
    if (d.b < 0 || (W.left !== d.a && W.right !== d.a)) return false;
    const b = W.left === d.a ? W.right : W.left;
    if (b < 0) return false;
    const from = plan.rooms[d.b];
    from.doors = from.doors.filter((q) => q !== d);
    plan.rooms[b].doors.push(d);
    d.b = b;
  }
  old.cuts = old.cuts.filter((q) => q !== c);
  Object.assign(c, { t0: t - w / 2, t1: t + w / 2 });
  W.cuts.push(c);
  const sg = W.left === d.a ? 1 : -1;
  Object.assign(d, { at: onWall(W, t), n: [-W.dz * sg, W.dx * sg], w, wall: W });
  if (d.b >= 0) remark(plan, rectOf([was, d.at]), stairs);
  return true;
}

export function rejoin(plan: Plan) {
  if (!plan.free(plan.root)) { const k = plan.nearest(...plan.pt(plan.root), 3, (q) => plan.free(q)); if (k >= 0) plan.root = k; }
  plan.reach = plan.flood(plan.starts());
  for (const r of plan.rooms) {
    const k = plan.grid.idx(r.spot[0], r.spot[1]);
    if (r.reached && !plan.reach[k]) { const q = plan.nearest(r.spot[0], r.spot[1], 4, (c) => !!plan.reach[c] && plan.cellRoom[c] === r.i); if (q >= 0) r.spot = plan.pt(q); }
  }
}

export function pushBack(plan: Plan, d: Door, from: XZ, w: number, stairs: Rect[] = []) {
  const W = d.wall, far = along(W, from) < W.len / 2, width = Math.min(w, d.w);
  return moveDoor(plan, d, W, clamp(far ? W.len : 0, width / 2 + JAMB, W.len - width / 2 - JAMB), width, stairs);
}
