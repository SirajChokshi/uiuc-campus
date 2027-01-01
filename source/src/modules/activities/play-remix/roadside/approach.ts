import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import { dist, type Path } from '../../graph.ts';
import { add, fwd, line, reachable, right } from '../../packs/encounters/layout.ts';
import type { Net, Snap } from '../../play-popin/pursuit/drive/net.ts';
import type { Sites } from '../../sites.ts';
import type { Chart } from './routes.ts';

export interface Eye {
  at: XZ; look: XZ;
  wide: number;
  me: XZ; yaw: number; speed: number;
}

export const SIGHT = { car: 275, person: 200 };

export function inView(sites: Pick<Sites, 'clearLine'>, eye: Pick<Eye, 'at' | 'look' | 'wide'>, p: XZ, r: number, far: number) {
  const dx = p[0] - eye.at[0], dz = p[1] - eye.at[1], d = Math.hypot(dx, dz);
  if (d - r > far) return false;
  if (d < r + 8) return true;
  const depth = dx * eye.look[0] + dz * eye.look[1], side = Math.abs(dz * eye.look[0] - dx * eye.look[1]);
  if (depth < -r - 4) return false;
  if (side - r * 1.5 - 2 > Math.max(depth, 0) * eye.wide * 1.25) return false;
  if (d < 30) return true;
  const n: XZ = [-dz / d, dx / d];
  return sites.clearLine(eye.at, p) || sites.clearLine(eye.at, add(p, n, r + 1.5)) || sites.clearLine(eye.at, add(p, n, -r - 1.5));
}

export function hidden(sites: Pick<Sites, 'clearLine'>, eye: Eye, p: XZ, r: number, far: number) {
  if (inView(sites, eye, p, r, far)) return false;
  const on = Math.min(20, Math.max(6, eye.speed * 1.2)), F = fwd(eye.yaw);
  const next = { at: add(eye.at, F, on), look: eye.look, wide: eye.wide };
  if (dist(p, eye.at) - r > far) return true;
  return !inView(sites, next, p, r, far);
}


export interface DriveIn {
  path: Path; at: XZ; yaw: number;
    eta: number;
    passes: boolean;
    pace: number;
    cost: number;
}

const feeders = new WeakMap<Net, number[][]>();
function into(net: Net) {
  let f = feeders.get(net);
  if (!f) { f = net.nodes.map(() => []); for (const l of net.legs) if (!l.wrong) f[l.to].push(l.id); feeders.set(net, f); }
  return f;
}

export function snapTo(c: Chart, p: XZ, yaw: number, r = 14): Snap | null {
  const F = fwd(yaw);
  for (const q of c.net.near(p[0], p[1], r)) {
    const dot = q.dx * F[0] + q.dz * F[1];
    if (Math.abs(dot) < 0.7) continue;
    const o = dot > 0 ? q : c.net.flip(q);
    if (o && !c.net.legs[o.leg].wrong) return o;
  }
  return null;
}

interface Back { legs: number[]; run: number; turns: number }

export function playerEta(eye: Eye, p: XZ) {
  const d = dist(eye.me, p), F = fwd(eye.yaw), along = ((p[0] - eye.me[0]) * F[0] + (p[1] - eye.me[1]) * F[1]) / (d || 1);
  if (eye.speed < 3 || along < 0.5) return 30;
  return d / Math.max(6, eye.speed);
}

export function driveIn(c: Chart, sites: Sites, eye: Eye, to: XZ, yaw: number, taken: (p: XZ, r: number) => boolean = () => false, most = 320): DriveIn | null {
  const end = snapTo(c, to, yaw);
  if (!end) return null;
  const net = c.net, back = into(net), due = playerEta(eye, to);
  let best: DriveIn | null = null;
  const open: Back[] = [{ legs: [end.leg], run: end.s, turns: 0 }];
  let looked = 0;
  while (open.length && looked++ < 60) {
    open.sort((a, b) => a.run + a.turns * 40 - (b.run + b.turns * 40));
    const b = open.shift()!, l = net.legs[b.legs[0]], top = b.legs.length === 1 ? end.s : l.len, base = b.run - top;
    let found = false;
    for (let m = Math.max(30, Math.ceil((base + 1) / 10) * 10); m <= b.run && m <= most; m += 10) {
      const s = top - (m - base);
      if (s < 4 && net.degree[l.from] > 2) continue;
      const q = net.at(l, s), p: XZ = [q.x, q.z];
      if (dist(p, eye.me) < 35 || !hidden(sites, eye, p, 3.5, SIGHT.car) || taken(p, 9)) continue;
      const path = c.plan.path({ legs: b.legs, a: s, b: end.s, cost: 0 }, 'direct');
      if (path.length < 15) continue;
      const on = path.project(eye.me), passes = on.d < 8 && on.s > 5;
      if (passes && (on.s < 30 || path.sample(on.s).width < (eye.speed < 4 ? 11 : 7))) break;
      const pace = passes ? Math.min(27, Math.max(18, eye.speed + 10)) : 16;
      const eta = path.length / (pace * 0.8) + b.turns * 2 + 2;
      const late = Math.max(0, eta - due + 1.5);
      const cost = eta + late * 3 + (passes ? 10 : 0) + b.turns;
      if (!best || cost < best.cost) {
        const spot = c.laneOn(path, 0);
        best = { path, at: spot.at, yaw: spot.yaw, eta, passes, pace, cost };
      }
      found = true;
      break;
    }
    if (found || b.run >= most || b.legs.length > 8) continue;
    for (const i of back[l.from]) {
      const o = net.legs[i];
      if (i === l.back || b.legs.some((k) => net.legs[k].pair === o.pair) || o.road.bridge || o.road.tunnel) continue;
      const dot = o.bx * l.ax + o.bz * l.az;
      if (dot < -0.4) continue;
      open.push({ legs: [i, ...b.legs], run: b.run + o.len, turns: b.turns + (dot < 0.7 ? 1 : 0) });
    }
  }
  return best;
}


export interface WalkIn { path: Path; at: XZ; yaw: number;   pace: number }

const clearWay = (sites: Sites, a: XZ, b: XZ) => {
  if (!reachable(sites, a, b)) return false;
  const n = Math.ceil(dist(a, b) / 2);
  for (let i = 1; i < n; i++) if (sites.blocked([a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], 0.3)) return false;
  return true;
};

export function walkIn(sites: Sites, eye: Eye, to: XZ, yaw: number, seconds = 10, taken: (p: XZ, r: number) => boolean = () => false): WalkIn | null {
  const most = Math.min(60, Math.max(20, seconds * 5)), R = right(yaw), F = fwd(yaw);
  const hide = (p: XZ) => dist(p, eye.me) > 20 && !sites.blocked(p, 0.5) && !sites.onRoadway(p) && hidden(sites, eye, p, 1, SIGHT.person) && !taken(p, 2);
  const make = (pts: XZ[]): WalkIn => {
    const path = line(pts);
    return { path, at: pts[0], yaw: yawFromDir(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), pace: Math.min(5.5, Math.max(3.5, path.length / Math.max(4, seconds))) };
  };
  for (let d = 10; d <= most; d += 5) for (const k of [0, 0.5, -0.5, 1, -1, 1.4, -1.4]) {
    const dir = fwd(yaw - Math.PI / 2 + k), p = add(to, dir, d);
    if (hide(p) && clearWay(sites, p, to)) return make([p, to]);
  }
  for (const along of [8, 14, 20, 28, 36]) {
    if (along > most - 8) break;
    for (const sgn of [1, -1]) {
      const c = add(to, F, along * sgn);
      if (sites.blocked(c, 0.4) || sites.onRoadway(c) || !clearWay(sites, c, to)) continue;
      for (let d = 8; along + d <= most; d += 6) {
        const p = add(c, R, d);
        if (sites.blocked(p, 0.4)) break;
        if (hide(p) && clearWay(sites, p, c)) return make([p, c, to]);
      }
    }
  }
  return null;
}


export interface Entry {
  drive: DriveIn | null;
  walk: WalkIn | null;
  rides: boolean;
  cost: number;
}

export interface Spot { at: XZ; center: XZ; yaw: number; walk: XZ | null }

export function entryTo(c: Chart, sites: Sites, eye: Eye, s: Spot, walk: boolean, taken?: (p: XZ, r: number) => boolean): Entry | null {
  const due = playerEta(eye, s.center);
  let drive: DriveIn | null = null;
  if (!hidden(sites, eye, s.at, 3.5, SIGHT.car)) {
    drive = driveIn(c, sites, eye, s.center, s.yaw, taken);
    if (!drive) return null;
  }
  let w: WalkIn | null = null, rides = false, cost = (drive ? drive.cost : 0) + Math.max(0, dist(eye.me, s.at) - 120 - eye.speed * 6) * 0.05;
  if (walk && s.walk && !hidden(sites, eye, s.walk, 1, SIGHT.person)) {
    w = walkIn(sites, eye, s.walk, s.yaw, Math.min(12, Math.max(6, due)), taken);
    if (w) cost += Math.max(0, w.path.length / w.pace - due) * 2;
    else { rides = true; cost += 10; }
  }
  return { drive, walk: w, rides, cost };
}

export function leadFor(speed: number, min: number, max: number): [number, number] {
  const more = Math.min(120, Math.max(0, speed - 3) * 9);
  return [min + more * 0.7, Math.min(260, max + more + 50)];
}
