import type { Lane } from '../graph.ts';
import { sample, yawOf } from '../path.ts';
import type { Box, Kerbs, Size } from './kerb.ts';
import { manoeuvre, touch, type Manoeuvre } from './turn.ts';

const P = sample(), Q = sample();
const boxes: Box[] = [];

export interface About { m: Manoeuvre; onto: Lane;   on: number; x: number; z: number }

export function fitTurn(K: Kerbs, lane: Lane, x: number, z: number, yaw: number, c: Size, self?: unknown, near?: Box[], more?: readonly Box[]): { m: Manoeuvre; onto: Lane } | null {
  const e = lane.edge, back = e.rev;
  if (!back?.lanes.length) return null;
  const here = e.lanes[e.lanes.length - 1], s = here.path.project(x, z).s;
  here.path.at(s, P);
  const fx = P.dx, fz = P.dz, ox = P.x + fz * here.lat, oz = P.z - fx * here.lat;
  const far = back.lanes[back.lanes.length - 1];
  const right = here.lat + K.edge(here, s, 1), left = far.lat + K.edge(far, far.path.project(x, z).s, 1);
  const list = (near ?? K.ground.parked(x, z, 25, (boxes.length = 0, boxes))).filter((b) => (self === undefined || b.ref !== self) && Math.abs(b.x - x) < 25 && Math.abs(b.z - z) < 25);
  const who: Box[] = [];
  K.ground.props?.(x, z, 25, who);
  for (const b of who) if (b.afoot) list.push({ x: b.x, z: b.z, dx: b.dx, dz: b.dz, hw: 0.8, hl: 0.8 });
  if (more) list.push(...more);
  const { hl, hw } = c;
  const lat0 = (z - oz) * fx - (x - ox) * fz, top = Math.max(right + 0.25, lat0 + hw + 0.05);
  const dx0 = -Math.sin(yaw), dz0 = -Math.cos(yaw), close = list.filter((b) => touch(x, z, dx0, dz0, hw + 0.1, hl + 0.15, b));
  const clear = (cx: number, cz: number, dx: number, dz: number) => {
    const lat = (cz - oz) * fx - (cx - ox) * fz, ex = Math.abs(dz * fx - dx * fz) * hl + Math.abs(dx * fx + dz * fz) * hw;
    if (lat + ex > top || lat - ex < -left - 0.25) return false;
    for (const b of list) if (touch(cx, cz, dx, dz, hw + 0.1, hl + 0.15, b) && !(close.length && close.includes(b) && !touch(cx, cz, dx, dz, hw, hl, b))) return false;
    return true;
  };
  let best: { m: Manoeuvre; onto: Lane } | null = null;
  for (const l of back.lanes) {
    l.path.at(l.path.project(x, z).s, Q);
    const m = manoeuvre(x, z, yaw, Q.x, Q.z, Q.dx, Q.dz, hl, clear);
    if (m && (!best || m.secs < best.m.secs - 1)) best = { m, onto: l };
    if (m && m.legs <= 1) break;
  }
  return best;
}

export function findTurn(K: Kerbs, lane: Lane, x: number, z: number, yaw: number, c: Size, from: number, self?: unknown, reach = 40): About | null {
  const s0 = lane.path.project(x, z).s;
  lane.path.at(s0, P);
  const off = (z - P.z) * P.dx - (x - P.x) * P.dz;
  lane.path.at(s0 + from + reach / 2, Q);
  const near = K.ground.parked(Q.x, Q.z, reach / 2 + 30, []);
  for (let on = from; on <= from + reach; on += 6) {
    const s = s0 + on;
    if (on > 0.5 && s > lane.len - 6) break;
    let px = x, pz = z, py = yaw;
    if (on > 0.5) {
      lane.path.at(s, P, Math.abs(off) > 0.5 && on < 10 ? off : 0);
      px = P.x; pz = P.z; py = yawOf(P.dx, P.dz);
    }
    const f = fitTurn(K, lane, px, pz, py, c, self, near);
    if (f) return { ...f, on, x: px, z: pz };
  }
  return null;
}
