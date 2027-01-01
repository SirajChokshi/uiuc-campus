import type { Polygon, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { inPoly, polyArea } from '../geom.ts';
import { fittingOf } from '../hero-site.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { deepOver, noteRakes } from './tall-rooms.ts';
import { colliderDips, noteDeep, shared, type Authored } from './walkstair-dips.ts';
import { landOf } from './walkstair-fit.ts';
import { walksOf } from './walkstair-spec.ts';
import { stairRooms, treadPoly, treadsOf, type Tread } from './walkstair-treads.ts';

const noted = new WeakMap<HeroSpec, { n: number; dips: Authored[]; treads: Tread[][] }>();

const roomsOf = (spec: HeroSpec): Authored[] => spec.levels.flatMap((l) => l.rooms.map((r) => {
  if (Math.min(r.y, r.spot.y) < l.y) noteDeep(r.room.polygon, (level, y, h) => deepOver(spec, l, r, level, y, h, (n) => floorOf(spec, n)));
  return {
    poly: r.room.polygon, lo: Math.min(r.y, r.spot.y), hi: r.y + Math.max(2, r.h), level: floorOf(spec, l.level), name: r.room.name || r.room.id,
    void: r.room.kind === 'void', floor: l.y, stair: /stair/i.test(`${r.room.kind} ${r.room.name ?? ''}`),
  }; }));

function hollowOwner(poly: Polygon, y: number, rooms: Authored[], spec: HeroSpec) {
  const all = polyArea(poly) || 1;
  let best: Authored | null = null, score = Infinity;
  for (const r of rooms) {
    if (r.void || r.hi <= y) continue;
    const share = shared(poly, [r.poly], []) / all;
    if (share < 0.2) continue;
    const s = Math.abs(r.lo - y) - share * 0.5 + (r.lo - y > 2.5 ? 2 : 0);
    if (s < score) { score = s; best = r; }
  }
  const l = spec.levels.findLast((q) => q.y <= y + 1) ?? spec.levels[0];
  if (best && best.lo - y <= 2.5) return best;
  if (best && floorOf(spec, l.level) === best.level) return best;
  return { poly, lo: l.y, hi: l.y + Math.max(2, l.h), level: floorOf(spec, l.level), name: l.name || `level ${l.level}`, floor: l.y };
}

function declared(spec: HeroSpec): Authored[] {
  const rooms = roomsOf(spec), out = [...rooms];
  for (const h of fittingOf(spec)?.hollows ?? []) {
    const r = hollowOwner(h.poly, h.y, rooms, spec);
    out.push({ poly: h.poly, lo: h.y, hi: Math.max(r.hi, h.y + 2), level: r.level, floor: r.floor, name: `the hollow in ${r.name}`, stair: r.stair, dip: true });
  }
  for (const x of spec.exits) {
    const l = spec.levels.find((q) => q.level === x.inside.level);
    if (!l) continue;
    const y = Math.min(x.at.y, x.inside.y), r = l.rooms.find((q) => inPoly(q.room.polygon, ...x.inside.at));
    if (y > Math.min(r?.y ?? l.y, r?.spot.y ?? l.y) - 0.05) continue;
    const a = x.at.at, b = x.inside.at, d = Math.hypot(b[0] - a[0], b[1] - a[1]), u: XZ = d > 0.01 ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [1, 0], w = Math.max(0.8, x.width / 2 + 0.2);
    const p = (s: number, t: number): XZ => [a[0] + u[0] * s - u[1] * t, a[1] + u[1] * s + u[0] * t];
    out.push({ poly: [[p(-1.5, -w), p(d + 0.6, -w), p(d + 0.6, w), p(-1.5, w)]], lo: y, hi: y + 2.4, level: floorOf(spec, l.level), floor: l.y, name: `exit ${x.id}`, dip: true });
  }
  for (const k of spec.stairs) {
    if (k.at.level !== k.to.level) {
      const [e, u] = k.at.y < k.to.y ? [k.at, k.to] : [k.to, k.at], l = spec.levels.find((q) => q.level === e.level);
      if (!l) continue;
      const a = e.at, b = u.at, d = Math.hypot(b[0] - a[0], b[1] - a[1]), v: XZ = d > 0.01 ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [1, 0], w = d < (u.y - e.y) * 1.2 ? 1.2 : 0.8;
      const p = (s: number, t: number): XZ => [a[0] + v[0] * s - v[1] * t, a[1] + v[1] * s + v[0] * t];
      const r = l.rooms.find((q) => inPoly(q.room.polygon, ...a));
      out.push({ poly: k.well ?? [[p(-0.6, -w), p(d + 0.6, -w), p(d + 0.6, w), p(-0.6, w)]], lo: e.y, hi: u.y + 2.1, level: floorOf(spec, l.level), floor: l.y, name: r ? `the stair in ${r.room.name || r.room.id}` : 'an authored stair', stair: true, dip: true, top: u.y });
      continue;
    }
    const l = spec.levels.find((q) => q.level === k.at.level), e = k.at.y < k.to.y ? k.at : k.to;
    const r = l?.rooms.find((q) => inPoly(q.room.polygon, ...e.at));
    if (!l || !r || e.y > Math.min(r.y, r.spot.y) - 0.05) continue;
    const a = k.at.at, b = k.to.at, d = Math.hypot(b[0] - a[0], b[1] - a[1]), u: XZ = d > 0.01 ? [(b[0] - a[0]) / d, (b[1] - a[1]) / d] : [1, 0];
    const p = (s: number, t: number): XZ => [a[0] + u[0] * s - u[1] * t, a[1] + u[1] * s + u[0] * t];
    out.push({ poly: k.well ?? [[p(-0.5, -0.7), p(d + 0.5, -0.7), p(d + 0.5, 0.7), p(-0.5, 0.7)]], lo: e.y, hi: r.y + Math.max(2, r.h), level: floorOf(spec, l.level), floor: l.y, name: `the steps in ${r.room.name || r.room.id}`, dip: true });
  }
  return out;
}

function climbs(spec: HeroSpec): Authored[] {
  const out: Authored[] = [];
  spec.stairs.forEach((k, n) => {
    if (k.at.level === k.to.level) return;
    const [e, u] = k.at.y < k.to.y ? [k.at, k.to] : [k.to, k.at], l = spec.levels.find((q) => q.level === e.level);
    if (!l) return;
    const one = (poly: Polygon, lo: number, top: number) => out.push({ poly, lo, hi: top + 2.1, top, level: floorOf(spec, l.level), floor: l.y, name: 'an authored stair', stair: true, dip: true, flight: true });
    const treads = noted.get(spec)?.treads[n] ?? [];
    if (treads.length) { for (const t of treads) one(treadPoly(t), t.lo, t.hi); return; }
    if (k.well) return;
    const rooms = stairRooms(spec, k);
    for (const { r } of rooms) one(r.room.polygon, e.y, u.y);
    if (rooms.length || Math.hypot(u.at[0] - e.at[0], u.at[1] - e.at[1]) >= (u.y - e.y) * 1.2) return;
    const reach = Math.min(8, (u.y - e.y) * 0.9);
    for (const q of [e, u]) {
      const [fx, fz] = yawForward(q.yaw), p = (s: number, t: number): XZ => [q.at[0] + fx * s - fz * t, q.at[1] + fz * s + fx * t];
      one([[p(-0.3, -1), p(reach, -1), p(reach, 1), p(-0.3, 1)]], e.y, u.y);
    }
  });
  return out;
}

export const authoredOf = (spec: HeroSpec): Authored[] => {
  const treads = noted.get(spec)?.treads ?? [];
  let n = 0;
  const traced = spec.stairs.flatMap((k, i) => (k.at.level !== k.to.level && spec.levels.some((l) => l.level === (k.at.y < k.to.y ? k.at.level : k.to.level)) ? [!k.well && !!treads[i]?.length] : []));
  return [...declared(spec).map((a) => (a.top !== undefined && traced[n++] ? { ...a, traced: true } : a)), ...(noted.get(spec)?.dips ?? []), ...climbs(spec)];
};

export function noteCollider(spec: HeroSpec, v: ArrayLike<number>, i: ArrayLike<number>) {
  noteRakes(spec, v, i);
  if (!walksOf(spec).length || noted.get(spec)?.n === i.length) return false;
  const own = walksOf(spec).map((w) => ({ well: [w.well] as Polygon, land: [landOf(w)] as Polygon, y: w.y }));
  const dips = colliderDips(v, i, declared(spec), own);
  const had = noted.get(spec)?.dips.length ?? 0, treads = spec.stairs.map((k) => (k.at.level === k.to.level ? [] : treadsOf(spec, k, v, i)));
  noted.set(spec, { n: i.length, dips, treads });
  return dips.length > 0 || had > 0 || treads.some((t) => t.length > 0);
}

const flights = new WeakMap<HeroSpec, { of: unknown; list: Authored[] }>();
export function authoredStairs(spec: HeroSpec): Authored[] {
  const of = noted.get(spec), had = flights.get(spec);
  if (had && had.of === of) return had.list;
  const list = authoredOf(spec).filter((a) => a.stair && a.top !== undefined && !a.traced);
  flights.set(spec, { of, list });
  return list;
}
