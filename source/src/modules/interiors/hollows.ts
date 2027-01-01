
import type { Polygon, XZ } from '../../core/data.ts';
import { prisms, type Prism } from './carve.ts';
import { inPoly, rd, rectOf, rw, segDist } from './geom.ts';
import { someOpen } from './hero-open.ts';
import type { HeroLevel, HeroRoom, HeroSpec, Place } from './hero-spec.ts';

export interface HeroHollow { outline: XZ[] | Polygon; y: number }
export interface Hollow { poly: Polygon; y: number }
export interface Flight { at: Place; to: Place; well?: Polygon }

const SKY = 1e4;
const PLAY = 0.15;
const joins = (k: Flight, a: HeroLevel, b: HeroLevel) => (k.at.level === a.level && k.to.level === b.level) || (k.at.level === b.level && k.to.level === a.level);
const ends = (k: Flight) => (k.at.y < k.to.y ? [k.at, k.to] : [k.to, k.at]);

export function flightsOf(spec: HeroSpec): Flight[] {
  const out: Flight[] = [...spec.stairs];
  for (const k of spec.hops) {
    if (k.leave || (k.kind !== 'stairs' && k.kind !== 'ramp')) continue;
    const [a, b] = ends(k);
    if (!out.some((q) => { const [c, d] = ends(q); return c.level === a.level && d.level === b.level && Math.hypot(c.at[0] - a.at[0], c.at[1] - a.at[1]) < 3; })) out.push(k);
  }
  return out;
}

export function stairwells(spec: HeroSpec): HeroLevel[] {
  const L = spec.levels, flights = flightsOf(spec);
  return L.filter((l) => l.sunken && L.some((up) => up.y > l.y && someOpen(up) && (spec.stairs.some((k) => joins(k, l, up)) || draws(spec, up, l) && flights.some((k) => joins(k, l, up)))));
}

function draws(s: HeroSpec, l: HeroLevel, q: HeroLevel) {
  return q === l || (l.sees ? l.sees.includes(q.level) : Math.abs(s.levels.indexOf(q) - s.levels.indexOf(l)) <= 1 && (q.sealed === l.sealed || (!q.sealed && someOpen(l)) || s.stairs.some((k) => joins(k, l, q))));
}

function hull(pts: XZ[]): XZ[] {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (q: XZ[]) => { const o: XZ[] = []; for (const c of q) { while (o.length > 1 && (o.at(-1)![0] - o.at(-2)![0]) * (c[1] - o.at(-2)![1]) - (o.at(-1)![1] - o.at(-2)![1]) * (c[0] - o.at(-2)![0]) <= 0) o.pop(); o.push(c); } o.pop(); return o; };
  return [...half(p), ...half(p.reverse())];
}

export function flightVoid(k: Flight, spec: HeroSpec): Prism[] {
  const [a, b] = ends(k), d = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]), rise = b.y - a.y;
  if (d > 30 && !k.well) return [];
  const r = d < rise * 1.2 ? 3 : 1.5, top = Math.max(b.y + 2, a.y + 3);
  const rim = [a, b].flatMap((e) => Array.from({ length: 8 }, (_, i): XZ => [e.at[0] + Math.cos(i * Math.PI / 4) * r, e.at[1] + Math.sin(i * Math.PI / 4) * r]));
  const out = prisms(k.well ?? [hull(rim)], a.y - 0.3, top);
  for (const l of spec.levels) for (const q of l.rooms) {
    if (q.level !== a.level && q.level !== b.level) continue;
    if (q.area > 150 || !/stair|steps|ramp/i.test(`${q.room.kind} ${q.room.name ?? ''}`)) continue;
    const ring = q.room.polygon[0], box = rectOf([a.at, b.at]);
    if (q.box.x0 > box.x1 + 2 || q.box.x1 < box.x0 - 2 || q.box.z0 > box.z1 + 2 || q.box.z1 < box.z0 - 2) continue;
    if (inPoly(q.room.polygon, ...a.at) || inPoly(q.room.polygon, ...b.at) || ring.some((c) => segDist(c[0], c[1], a.at, b.at).d < 3)) out.push(...prisms(q.room.polygon, a.y - 0.3, top, 0.2));
  }
  return out;
}

export const voidOf = (h: Hollow) => prisms(h.poly, h.y - 0.3, SKY);

export function dips(spec: HeroSpec, ground: (x: number, z: number) => number): HeroRoom[] {
  return spec.levels.filter((l) => !l.sunken && !l.sealed).flatMap((l) => l.rooms.filter((r) => {
    if (r.room.id === `${spec.id}:${l.level}`) return false;
    const floor = Math.min(r.y, r.spot.y) - PLAY, ring = r.room.polygon[0], high = (x: number, z: number) => ground(x, z) > floor;
    if (high(...r.spot.at) || ring.some((p) => high(...p))) return true;
    const step = Math.max(1, Math.sqrt(rw(r.box) * rd(r.box) / 400));
    for (let x = r.box.x0 + step / 2; x < r.box.x1; x += step) for (let z = r.box.z0 + step / 2; z < r.box.z1; z += step) if (high(x, z) && inPoly(r.room.polygon, x, z)) return true;
    return false;
  }));
}
