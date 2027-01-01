import type { Area, XZ } from '../../../../core/data.ts';
import { boundsOf, centroid, inPolygon, ringArea, wrapAngle } from '../../../../core/geo.ts';
import type { ParkingStall } from '../../../world/api.ts';
import { dist } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import { isCarRoad, type Sites } from '../../sites.ts';
import { isStreet, local, relative, type Rng } from './routes.ts';
import type { Level, Move } from './rules.ts';

export interface Stall { at: XZ; yaw: number; w: number; l: number }
export interface Aisle {
  origin: XZ; yaw: number; length: number;
  half: number;
  rows: Map<number, { u: number; st: Stall }[]>;
}
export interface Lot { id: string; name: string; place: string; center: XZ; aisle: Aisle; lot: boolean }

export interface Pose { at: XZ; yaw: number }
export interface Bay {
  move: Move; at: XZ; yaw: number;
  w: number; l: number;
  gate: Pose; u: number;   side: number;
  cars: Pose[]; cones: XZ[];
}
export interface Course { start: Pose; bays: Bay[]; aisle: { a: Pose; length: number; reach: number }}

type Free = (at: XZ, yaw: number, w: number, l: number) => boolean;

const NO_LOT = /hospital|medical|health|vascular|heart|clinic|care|church|school|police|fire|cemetery|ambulance|memorial(?! stadium)/i;

export const fromWorld = (s: ParkingStall): Stall => ({ at: [s.x, s.z], yaw: s.yaw, w: s.width, l: s.length });

function axis(ring: XZ[]) {
  let best = 0, yaw = 0;
  ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length], d = dist(a, b); if (d > best) { best = d; yaw = Math.atan2(-(b[0] - a[0]), -(b[1] - a[1])); } });
  return yaw;
}

export function guessStalls(area: Area): Stall[] {
  const ring = area.polygon[0], c = centroid(ring), yaw = axis(ring), ext = ring.map((p) => relative(c, yaw, p));
  const f0 = Math.min(...ext.map((e) => e[0])), f1 = Math.max(...ext.map((e) => e[0])), r0 = Math.min(...ext.map((e) => e[1])), r1 = Math.max(...ext.map((e) => e[1]));
  const out: Stall[] = [], W = 2.8, L = 5.4, pitch = 19;
  const ok = (p: XZ, y: number) => [[1, 1], [1, -1], [-1, 1], [-1, -1]].every(([i, j]) => inPolygon(area.polygon, ...local(p, y, (i * L) / 2 + i * 0.8, (j * W) / 2)));
  const n = Math.max(1, Math.floor((r1 - r0) / pitch));
  for (let i = 0, r = (r0 + r1) / 2 - ((n - 1) * pitch) / 2; i < n && out.length < 600; i++, r += pitch) for (const side of [1, -1]) for (let f = f0 + 10; f < f1 - 10; f += W) {
    const at = local(c, yaw, f, r + side * (4.2 + L / 2)), y = wrapAngle(yaw - (side * Math.PI) / 2);
    if (ok(at, y)) out.push({ at, yaw: y, w: W, l: L });
  }
  return out;
}

export function findAisles(stalls: Stall[], need: number, free: Free): Aisle[] {
  const out: Aisle[] = [], seen = new Set<Stall>();
  for (const s of stalls) {
    if (seen.has(s)) continue;
    const mid = local(s.at, s.yaw, -(s.l / 2 + 3.8)), yaw = wrapAngle(s.yaw + Math.PI / 2);
    const near: { u: number; v: number; side: number; st: Stall }[] = [];
    for (const o of stalls) {
      if (Math.abs(o.at[0] - mid[0]) > 110 || Math.abs(o.at[1] - mid[1]) > 110) continue;
      const turn = wrapAngle(o.yaw - yaw);
      if (Math.abs(Math.abs(turn) - Math.PI / 2) > 0.12) continue;
      const side = turn < 0 ? 1 : -1, [u, v] = relative(mid, yaw, local(o.at, o.yaw, -o.l / 2));
      if (Math.abs(u) < 90 && v * side > 2.5 && v * side < 6.5) near.push({ u, v, side, st: o });
    }
    for (const q of near) seen.add(q.st);
    if (near.length < 12) continue;
    const med = (k: number) => { const a = near.filter((q) => q.side === k).map((q) => q.v).sort((m, n) => m - n); return a.length >= 6 ? a[a.length >> 1] : undefined; };
    let right = med(1), left = med(-1);
    if (right === undefined && left === undefined) continue;
    right ??= left! + 7.6; left ??= right - 7.6;
    const half = (right - left) / 2;
    if (half < 3.3) continue;
    const centre = local(mid, yaw, 0, (left + right) / 2);
    const rows = near.filter((q) => Math.abs(q.v * q.side - (q.side > 0 ? right! : -left!)) < 1).sort((a, b) => a.u - b.u);
    let best: [number, number] | null = null, a = 0;
    for (let k = 1; k <= rows.length; k++) if (k === rows.length || rows[k].u - rows[k - 1].u > 12) {
      const span: [number, number] = [rows[a].u, rows[k - 1].u];
      if (!best || span[1] - span[0] > best[1] - best[0]) best = span;
      a = k;
    }
    if (!best || best[1] - best[0] < need) continue;
    const len = Math.min(best[1] - best[0], 85), u0 = (best[0] + best[1] - len) / 2, origin = local(centre, yaw, u0);
    if (!free(local(origin, yaw, len / 2), yaw, half * 2 - 0.6, len)) continue;
    const map = new Map<number, { u: number; st: Stall }[]>([[1, []], [-1, []]]);
    for (const q of rows) if (q.u >= u0 - 4 && q.u <= u0 + len + 4) map.get(q.side)!.push({ u: q.u - u0, st: q.st });
    out.push({ origin, yaw, length: len, half, rows: map });
  }
  return out.sort((m, n) => n.length - m.length);
}

export function flip(a: Aisle): Aisle {
  const turn = (k: number) => a.rows.get(-k)!.map((q) => ({ u: a.length - q.u, st: q.st })).reverse();
  return { origin: local(a.origin, a.yaw, a.length), yaw: wrapAngle(a.yaw + Math.PI), length: a.length, half: a.half, rows: new Map([[1, turn(1)], [-1, turn(-1)]]) };
}

const MOVES: Move[][] = [['either', 'nose', 'back', 'parallel'], ['nose', 'back', 'nose', 'parallel'], ['nose', 'back', 'parallel', 'back', 'nose']];
export const SPAN = 52;

export function layCourse(aisle: Aisle, level: Level, rng: Rng, free: Free, car = { w: 1.8, l: 4.4 }): Course {
  const bays: (Bay & { reach: number })[] = [], start: Pose = { at: local(aisle.origin, aisle.yaw, 1), yaw: aisle.yaw };
  const span = (car.w + 2) / 2 + [2.3, 1.8, 1.5][level], gapLen = car.l + [6, 5.2, 4.6][level];
  const clear = (p: XZ, r: number) => bays.every((q) => dist(q.at, p) > r + q.reach);
  let k0 = rng() < 0.5 ? 1 : -1;
  const legs = [aisle, flip(aisle)];
  let leg = 0, u = 6;

  const moves = MOVES[level], loose = Math.max(9, (aisle.length - 24) / (moves.length - 1) * 0.85);
  const lay = (move: Move) => (move === 'parallel' ? curb : square);
  const curb: Maker = (A, at, k) => {
    const row = A.rows.get(k)!;
    if (![0, 6, -6].every((d) => row.some((q) => Math.abs(q.u - at - d) < 3.5))) return null;
    const c = local(A.origin, A.yaw, at, k * (A.half + 1.4));
    if (!clear(c, 8) || !free(c, A.yaw, 3.2, gapLen + 10)) return null;
    return { move: 'parallel', at: c, yaw: A.yaw, w: car.w + 0.8, l: car.l + 1.8, reach: 6, side: k,
      gate: { at: local(A.origin, A.yaw, at + 6.5, k * Math.max(0, A.half - 1.7)), yaw: A.yaw }, u: at,
      cars: [-1, 1].map((j) => ({ at: local(c, A.yaw, j * (gapLen / 2 + 2.5)), yaw: A.yaw })),
      cones: [-3, 0, 3].map((f) => local(c, A.yaw, f, k * (car.w / 2 + 1.2))) };
  };
  const square: Maker = (A, at, k, move) => {
    for (const { u: su, st } of A.rows.get(k)!.filter((q) => Math.abs(q.u - at) < 3).sort((m, n) => Math.abs(m.u - at) - Math.abs(n.u - at))) {
      const c = local(st.at, st.yaw, -0.5), gap = span;
      if (!clear(c, 6) || !free(c, st.yaw, car.w + 0.8, car.l + 0.3)) continue;
      const cars = [-1, 1].map((j) => ({ at: local(c, st.yaw, 0.8, j * gap), yaw: st.yaw })).filter((q) => free(q.at, q.yaw, 2, 4.7));
      if (!cars.length) continue;
      return { move, at: c, yaw: move === 'back' ? wrapAngle(st.yaw + Math.PI) : st.yaw, w: car.w + 0.9, l: car.l + 0.9, reach: 5.5, side: k,
        gate: { at: local(A.origin, A.yaw, su + (move === 'back' ? 6.5 : -8), -k * 1.2), yaw: A.yaw }, u: su, cars,
        cones: [-1, 1].map((j) => local(c, st.yaw, car.l / 2 + 0.8, j * 1.2)) };
    }
    return null;
  };
  const edge = (m: Move): [number, number] => (m === 'parallel' ? [10, aisle.length - 11] : m === 'back' ? [5, aisle.length - 9] : [10, aisle.length - 4]);
  for (const move of moves) {
    const [lo, hi] = edge(move);
    let bay: ReturnType<Maker> = null;
    for (let t = 0; t < 3 && !bay; t++) {
      const A = legs[leg % 2];
      for (let at = Math.max(u, lo); at <= hi && !bay; at += 1.4) for (const k of [k0, -k0]) if ((bay = lay(move)(A, at, k, move))) break;
      if (!bay) { leg++; u = 0; }
    }
    if (!bay) continue;
    bays.push(bay); k0 = -bay.side; u = bay.u + Math.max(bay.move === 'parallel' || bay.move === 'back' ? 12 : 0, loose);
  }
  return { start, bays, aisle: { a: { at: aisle.origin, yaw: aisle.yaw }, length: aisle.length, reach: aisle.half + 6.5 } };
}
type Maker = (A: Aisle, at: number, k: number, move: Move) => (Bay & { reach: number }) | null;

export function findLot(sites: Sites, stallsOf?: (x: number, z: number, r: number) => ParkingStall[], solid?: (p: XZ, r: number) => boolean): Lot | null {
  const b = sites.data.manifest.bounds, home = sites.spawn;
  const lots = (sites.data.areas ?? []).filter((a) => a.kind === 'parking' && a.polygon?.[0]?.length > 2 && !/multi|underground|rooftop|street|lane/.test(a.tags?.parking ?? '') && !NO_LOT.test(a.name ?? ''))
    .map((a) => ({ a, c: centroid(a.polygon[0]), size: Math.abs(ringArea(a.polygon[0])) }))
    .filter((q) => q.size > 2500 && sites.inBounds(q.c, 40));
  const cost = (q: (typeof lots)[number]) => dist(q.c, home) - Math.min(q.size, 15000) / 40 - (q.a.tags?.lot ? 150 : 0);
  lots.sort((m, n) => cost(m) - cost(n));
  const free: Free = (at, yaw, w, l) => {
    for (let f = -l / 2; f <= l / 2 + 0.01; f += Math.max(1.5, Math.min(6, l / 2))) for (const r of [-w / 2, 0, w / 2]) {
      const p = local(at, yaw, f, r);
      if (sites.blocked(p, 0.6) || solid?.(p, 0.6)) return false;
    }
    return true;
  };
  for (const need of [SPAN + 14, SPAN]) for (const { a, c } of lots.slice(0, 12)) {
    const bb = boundsOf(a.polygon[0]), mid: XZ = [(bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2], R = Math.hypot(bb.maxX - bb.minX, bb.maxZ - bb.minZ) / 2 + 2;
    if (Math.max(bb.maxX - bb.minX, bb.maxZ - bb.minZ) < need) continue;
    const real = stallsOf?.(mid[0], mid[1], R).filter((s) => s.areaId === a.id).map(fromWorld);
    const stalls = real ?? guessStalls(a);
    for (const aisle of findAisles(stalls, need, free).slice(0, 4)) {
      const inside = [0, 0.5, 1].every((k) => inPolygon(a.polygon, ...local(aisle.origin, aisle.yaw, k * aisle.length)));
      if (!inside) continue;
      const flipped = flip(aisle), pick = dist(flipped.origin, home) < dist(aisle.origin, home) ? flipped : aisle;
      if (layCourse(pick, 1, () => 0.3, free).bays.length < 4) continue;
      const place = neighbour(sites, c), code = a.tags?.lot ?? (/^[A-Z]{0,2}-?\d+[A-Z]?$/.test(a.name ?? '') ? a.name : '');
      const name = a.name && a.name !== code ? a.name : code ? `Lot ${code}` : `the lot${place ? ` by ${place}` : ''}`;
      return { id: a.id, name, place, center: local(aisle.origin, aisle.yaw, aisle.length / 2), aisle: pick, lot: true };
    }
  }
  const r = (b.maxX - b.minX) / 2;
  for (let k = 0; k < 60; k++) {
    const ang = k * 2.4, d = Math.min(r * 0.8, 60 + k * 14), p: XZ = [home[0] + Math.cos(ang) * d, home[1] + Math.sin(ang) * d];
    const h = sites.geo.nearestRoad(p[0], p[1], 200, isStreet);
    if (!h) continue;
    const yaw = Math.atan2(-h.dx, -h.dz), L = SPAN + 10, o = local([h.x, h.z], yaw, -L / 2, h.road.width / 2 + 16);
    const ring: XZ[] = [[-12, -12], [L + 12, -12], [L + 12, 12], [-12, 12]].map(([f, s]) => local(o, yaw, f, s));
    const area: Area = { id: 'field', kind: 'parking', polygon: [ring] };
    const ok: Free = (at, y, w, l) => free(at, y, w, l) && !sites.geo.roadsNear(at[0], at[1], l / 2 + 10, isCarRoad).some((q) => q.dist < q.road.width / 2 + w / 2 + 2 && !isAlong(at, y, w, l, q.x, q.z, q.road.width / 2));
    if (![0.25, 0.5, 0.75].every((t) => !sites.inVista(local(o, yaw, t * L)) && sites.fenceNear(local(o, yaw, t * L), 16) > 14)) continue;
    const aisle = findAisles(guessStalls(area), SPAN, (at, y, w, l) => free(at, y, w, l) && [0.2, 0.5, 0.8].every((t) => ok(local(at, y, (t - 0.5) * l), y, w, 4)))[0];
    if (aisle) return { id: 'field', name: 'the practice ground', place: h.road.name ?? '', center: local(aisle.origin, aisle.yaw, aisle.length / 2), aisle, lot: false };
  }
  return null;
}
const isAlong = (at: XZ, yaw: number, w: number, l: number, x: number, z: number, r: number) => { const [f, s] = relative(at, yaw, [x, z]); return Math.abs(f) > l / 2 + r || Math.abs(s) > w / 2 + r + 2; };

function neighbour(sites: Sites, p: XZ) {
  const l = sites.landmarks.filter((q) => dist(q.at, p) < 260).sort((m, n) => dist(m.at, p) - dist(n.at, p))[0];
  if (l) return l.name;
  const s = sites.buildingsAround(p, 0, 160, /academic|dorm|library|admin|cultur|athlet|museum|research|office/, 6, (q) => !!q.name && !UNSUITABLE.test(q.name) && !SOLEMN.test(q.name))[0];
  return s?.name ?? sites.streetAt(p) ?? '';
}
