import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorRoom } from '../api.ts';
import { edit } from '../climb/closedoff-edit.ts';
import { markNear } from '../climb/prep-grid.ts';
import { cutOf } from '../climb/sidegrade-fit.ts';
import { split, union } from '../fix/foyers-geom.ts';
import { clamp, inPoly, inset, polyArea, rectOf, rPoly, segDist } from '../geom.ts';
import { HALF, type Exit, type Plan, type Wall } from '../plan.ts';

export interface Opening { at: XZ; a: XZ; b: XZ; width: number; kind: 'door' | 'open' }

const roomAt = (f: InteriorFloor, p: XZ): InteriorRoom | undefined => f.rooms.find((q) => q.polygon?.[0] && inPoly(q.polygon, p[0], p[1]));

export function absorb(f: InteriorFloor, at: XZ, more: Opening[] = []) {
  const r = roomAt(f, at);
  if (!r || r.name || r.tenant || polyArea(r.polygon) > 12) return false;
  const opens = f.openings ?? [];
  const next = opens.filter((o) => o.between?.includes(r.id)).flatMap((o) => o.between!.filter((k) => k !== r.id));
  const hall = f.rooms.filter((q) => next.includes(q.id) && q.kind === 'corridor').sort((a, b) => polyArea(b.polygon) - polyArea(a.polygon))[0];
  if (!hall) return false;
  const u = union([hall.polygon, r.polygon]);
  if (u.length !== 1 || polyArea(u[0]) < polyArea(hall.polygon) + polyArea(r.polygon) - 1) return false;
  f.rooms = f.rooms.filter((q) => q !== r).map((q) => (q === hall ? { ...q, polygon: u[0] } : q));
  f.openings = opens.filter((o) => !(o.between?.includes(r.id) && o.between.includes(hall.id))).map((o) => (o.between?.includes(r.id) ? { ...o, between: o.between.map((k) => (k === r.id ? hall.id : k)) } : o));
  for (const o of more) {
    const a = roomAt(f, o.a), b = roomAt(f, o.b);
    if (a && b && a !== b) f.openings.push({ at: o.at, yaw: 0, width: o.width, kind: o.kind, between: [a.id, b.id] });
  }
  return true;
}

const CLEAR = 0.36 + HALF * 0.6;
const on = (w: Wall, t: number): XZ => [w.a[0] + w.dx * t, w.a[1] + w.dz * t];

export function give(f: InteriorFloor, a: XZ, b: XZ, to: XZ) {
  const from = roomAt(f, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]), into = roomAt(f, to);
  if (!from || !into || from === into) return false;
  const cut = split(from.polygon, [rPoly(rectOf([a, b]))]);
  if (cut.inside.length !== 1 || cut.outside.length !== 1) return false;
  const u = union([into.polygon, cut.inside[0]]);
  if (u.length !== 1) return false;
  f.rooms = f.rooms.map((q) => (q === from ? { ...q, polygon: cut.outside[0] } : q === into ? { ...q, polygon: u[0] } : q));
  return true;
}

export function slide(P: Plan, x: Exit, to: XZ, width: number) {
  const d = x.door, c = cutOf(x), q = P.frame.toLocal(to[0], to[1]);
  if (!c) return false;
  const w = d.wall;
  if (w.len < width + 0.2 || segDist(q[0], q[1], w.a, w.b).d > 0.5) return false;
  const t = clamp((q[0] - w.a[0]) * w.dx + (q[1] - w.a[1]) * w.dz, width / 2 + 0.1, w.len - width / 2 - 0.1);
  const t0 = t - width / 2, t1 = t + width / 2, hit = w.cuts.filter((k) => k !== c && k.t0 < t1 + 0.15 && k.t1 > t0 - 0.15);
  if (hit.some((k) => k.kind !== 'window')) return false;
  const old = [on(d.wall, c.t0), on(d.wall, c.t1)], room = P.rooms[Math.max(w.left, w.right)], g = P.grid;
  const gone = (o: { wall: Wall; at: XZ }) => o.wall === w && hit.some((k) => { const m = (o.at[0] - w.a[0]) * w.dx + (o.at[1] - w.a[1]) * w.dz; return m > k.t0 - 0.01 && m < k.t1 + 0.01; });
  P.windows = P.windows.filter((o) => !gone(o)); room.windows = room.windows.filter((o) => !gone(o));
  w.cuts = w.cuts.filter((k) => !hit.includes(k));
  c.t0 = t0; c.t1 = t1;
  d.at = on(w, t); d.w = width;
  markNear(g, P.block, old[0], old[1], CLEAR, 1);
  const a = on(w, t0 + 0.2), b = on(w, t1 - 0.2);
  g.forRect(inset(rectOf([a, b]), -CLEAR), (k) => { if (P.cellRoom[k] === d.a && P.block[k] === 1 && segDist(g.cx(k), g.cz(k), a, b).d < CLEAR) P.block[k] = 0; });
  const now = P.flood(P.starts());
  for (let k = 0; k < now.length; k++) if (P.reach[k] && P.free(k)) now[k] = 1;
  P.reach = now;
  const k = P.nearest(d.at[0] + d.n[0] * 2, d.at[1] + d.n[1] * 2, 2, (m) => !!P.reach[m] && P.cellRoom[m] === d.a);
  if (k >= 0) x.spot = P.pt(k);
  return true;
}

export function shut(P: Plan, at: XZ) {
  const q = P.frame.toLocal(at[0], at[1]), d = P.doors.find((o) => o.b >= 0 && Math.hypot(o.at[0] - q[0], o.at[1] - q[1]) < 1);
  return !!d && P.rooms[d.a].doors.length > 1 && P.rooms[d.b].doors.length > 1 && edit(P, (E) => E.shut(d));
}
