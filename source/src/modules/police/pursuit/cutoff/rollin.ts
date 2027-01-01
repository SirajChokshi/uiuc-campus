
import type { XZ } from '../../../../core/data.ts';
import { CAR_HL, CAR_HW, type Plan, type Room } from '../../bugtraffic/layout.ts';
import { legAt, type Site } from '../../bugtraffic/site.ts';
import type { Body, Driver } from '../../driver.ts';
import { clamp, isStreet, Path, smooth, type Edge, type RoadGraph, type Snap } from '../../nav.ts';
import { Field } from './approach.ts';
import { between, type Route } from './routes.ts';

const RUN = 22;
export const HURRY = 19;
export const GAP = 4.8;

const across = (t: number) => CAR_HL * Math.sin(t) + CAR_HW * Math.cos(t);

export function snapPlan(room: Room, side: number, most = 3): Plan | null {
  if (room.hi - room.lo > 13) { const m = (room.lo + room.hi) / 2; room = { lo: m - 6.5, hi: m + 6.5 }; }
  const width = room.hi - room.lo, kerb = side > 0 ? room.hi : room.lo, out = -side;
  const edge = kerb - side * (0.3 + GAP), shut = width - 0.3 - GAP;
  if (shut < 2.6) return null;
  const n = clamp(shut < 4.5 ? 2 : 3, 1, Math.max(1, Math.min(most, 3)));
  const t = clamp(Math.asin(clamp((shut - 1.8) / (2 * CAR_HL), 0.4, 0.75)), 0.45, 0.85), ext = across(t);
  const P: Plan = { kind: 'funnel', cars: [], props: [], gaps: [], posts: [], strip: null, from: -8, to: 10 };
  const a = kerb - side * 0.3;
  P.gaps.push({ a: 0, lo: Math.min(edge, a), hi: Math.max(edge, a) });
  for (let i = 0; i < n; i++) {
    const share = Math.min(Math.max(ext, shut - ext), ext + i * 1.8);
    const l = edge + out * share, at = i * 8;
    P.cars.push({ a: at, l, turn: Math.PI - out * t });
    P.to = Math.max(P.to, at + 8);
  }
  const first = P.cars[0];
  P.posts.push({ a: first.a + 4, l: first.l + out * 1.6, ta: first.a + 5, tl: first.l + out * 4, wave: false, car: 0 });
  return P;
}

export interface Arrival { from: Snap; yaw: [number, number]; pts: XZ[]; len: number }

const world = (S: Site, a: number, l: number): XZ => [S.x + S.dx * a - S.dz * l, S.z + S.dz * a + S.dx * l];

export function arrivals(G: RoadGraph, R: Route, S: Site, P: Plan, budget: number, hidden: (s: Snap) => boolean): Arrival[] | null {
  const back = S.s + P.to + RUN;
  if (back > R.path.len - 2) return null;
  const goal = legAt(R, back), barred = new Set<Edge>();
  for (const L of R.legs) if (L.at + L.len <= back && L.e !== goal.edge) barred.add(L.e);
  const max = Math.min(170, budget * HURRY - RUN - P.to);
  if (max < 30) return null;
  const F = new Field(G, goal, max, barred);
  const list = F.spots(25, max, 15).filter((s) => isStreet(s.edge.road)).sort((p, q) => F.far(p) - F.far(q));
  const down = between(R.path, back, S.s + P.to + 8);
  for (const s of list.slice(0, 40)) {
    if (!hidden(s)) continue;
    const w = F.way(s);
    if (!w || w.pts.length < 2) continue;
    const W = new Path(w.pts), e = W.at(Math.max(0, W.len - 6));
    if (e.dx * S.dx + e.dz * S.dz > 0.5) continue;
    const whole = new Path([...w.pts, ...down.slice(1)]);
    if (whole.len < P.cars.length * 12 + 20) continue;
    const out: Arrival[] = [];
    for (let i = 0; i < P.cars.length; i++) {
      const lead = (P.cars.length - 1 - i) * 12, q = whole.at(lead);
      if (lead > 0) {
        const o = G.snap(q.x, q.z, 6, (k) => isStreet(k.road));
        if (!o || !hidden(o)) break;
      }
      const c = P.cars[i], yaw = Math.atan2(-S.dx, -S.dz) + c.turn, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      const [x, z] = world(S, c.a, c.l);
      const pre: XZ = [x - fx * 7, z - fz * 7], mid = world(S, c.a + 16, c.l * 0.6);
      const pts: XZ[] = [...between(whole, lead, whole.len - 6), mid, pre, [x + fx * 1.2, z + fz * 1.2]];
      const sm = smooth(pts, 8);
      out.push({ from: s, yaw: [q.dx, q.dz], pts: sm, len: new Path(sm).len });
    }
    if (out.length === P.cars.length) return out;
  }
  return null;
}

export interface Rolling { wait: number; t: number; done: boolean }

export function roll(d: Driver, r: Rolling, dt: number, bodies: Body[]) {
  if (r.done) { d.halt(dt); return true; }
  r.t += dt;
  if (r.wait > 0) { r.wait -= dt; d.halt(dt); return false; }
  const left = d.remaining;
  if (!d.path || d.arrived || left < 1.6 || r.t > 16 || d.stuck > 3) { r.done = true; d.setPath([]); d.halt(dt, 14); return true; }
  d.update(dt, { speed: left < 16 ? 8 : 30, stopShort: 0, urgent: true, accel: 13, grip: 16, left: -1.5, right: 1.5, lane: 0, squeeze: 1 }, bodies);
  return false;
}
