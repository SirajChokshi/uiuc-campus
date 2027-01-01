import type { Polygon, XZ } from '../../../core/data.ts';
import { edgeDist, inPoly, polyArea, rectOf } from '../geom.ts';
import type { HeroHop, HeroRoom, HeroSpec } from '../hero-spec.ts';
import { coreDoor, coreNear, coresOf, stairNumber, type StairCore } from './staircore-spec.ts';

const DRUM = 'int_siebel_cs', FIVE = '5';
const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));
const CAP = /cap|door|gate|lid|plug|clos|block|seal|barrier|cover|shutter/i;
const FLIGHT = /flight|tread|riser|stringer|stair|steps|landing|shaft|walkway|^level[_:]/i;

export const drumCore = (spec: object): StairCore | undefined =>
  ((spec as { id?: string }).id === DRUM ? coresOf(spec).find((c) => stairNumber(c.id) === FIVE) : undefined);

export const isFlight = (name: string) => /^level[_:]/.test(name) || (FLIGHT.test(name) && !CAP.test(name));

export function drumLevels(spec: Pick<HeroSpec, 'levels'> & { stairs?: HeroSpec['stairs'] }): number[] {
  const c = drumCore(spec);
  if (!c) return [];
  const set = new Set(c.levels);
  for (const k of spec.stairs ?? []) if (off(c.outline, k.at.at) < 2 && off(c.outline, k.to.at) < 2) { set.add(k.at.level); set.add(k.to.level); }
  for (const l of spec.levels) if (l.rooms.some((r) => r.h > 5 && inPoly(c.outline, ...r.spot.at))) set.add(l.level);
  return spec.levels.map((l) => l.level).filter((n) => set.has(n));
}

const seen = new WeakMap<object, number[]>();
export function drumSees(spec: object, a: number, b: number) {
  const all = seen.get(spec);
  return !!all && all.includes(a) && all.includes(b);
}

export function seeDrum(spec: HeroSpec) {
  const all = drumLevels(spec);
  if (!all.length) return;
  seen.set(spec, all);
  for (const l of spec.levels) if (l.sees && all.includes(l.level)) l.sees = [...new Set([...l.sees, ...all.filter((n) => n !== l.level)])];
}

export const drumSeen = (spec: object): readonly number[] => seen.get(spec) ?? [];

export function drumOrder(spec: object, l: number): number[] {
  const all = drumSeen(spec), i = all.indexOf(l);
  if (i < 0) return [];
  return all.filter((n) => n !== l).sort((a, b) => Math.abs(all.indexOf(a) - i) - Math.abs(all.indexOf(b) - i) || a - b);
}

export function takeDrum(spec: object, l: number, take: (n: number) => boolean, order = drumOrder(spec, l)) {
  let down = true, up = true;
  for (const n of order) {
    if (n < l ? !down : !up) continue;
    if (take(n)) continue;
    if (n < l) down = false; else up = false;
  }
}

export const isDrumDoor = (spec: object, k: HeroHop) => { const c = drumCore(spec); return !!c && coreDoor(k)?.core === c; };

export function doorKeeps(spec: object, k: HeroHop): { keep: number[]; more: number[] } {
  const l = k.at.level;
  if (isDrumDoor(spec, k)) return { keep: [l], more: drumOrder(spec, l) };
  return { keep: [l, ...coreNear(spec, l, k.to.at)], more: [] };
}

export function drumHalls(spec: Pick<HeroSpec, 'levels'> & { hops?: HeroHop[] }): HeroRoom[] {
  const c = drumCore(spec);
  if (!c) return [];
  return (spec.hops ?? []).filter((k) => isDrumDoor(spec, k)).flatMap((k) => {
    const d = coreDoor(k)!;
    if (off(c.outline, d.at) < 0.5) return [];
    const r = spec.levels.find((l) => l.level === k.at.level)?.rooms.find((q) => inPoly(q.room.polygon, ...d.inside) && !inPoly(c.outline, ...q.spot.at));
    return r ? [r] : [];
  });
}

export interface DrumWell { r: HeroRoom; level: number; lo: number; hi: number; hall?: boolean }

export function drumWells(spec: Pick<HeroSpec, 'levels'> & { stairs?: HeroSpec['stairs']; hops?: HeroHop[] }): DrumWell[] {
  const c = drumCore(spec);
  if (!c) return [];
  const all = drumLevels(spec), rooms = spec.levels.flatMap((l) => l.rooms);
  const within = rooms.filter((r) => all.includes(r.level) && inPoly(c.outline, ...r.spot.at) && r.area < 1.5 * polyArea(c.outline));
  const own = c.rooms[0] ?? within[0];
  if (!own) return [];
  const lo = Math.min(c.lo, ...within.map((r) => r.y)), hi = Math.max(c.hi, ...within.map((r) => r.y + r.h));
  const well = (id: string, polygon: Polygon, a: number, b: number): DrumWell => ({
    r: { ...own, room: { id, kind: 'stairwell', name: 'Stair 5', polygon }, box: rectOf(polygon[0]), area: polyArea(polygon), y: a, h: b - a, spot: { ...own.spot, y: a } },
    level: all[0], lo: a, hi: b,
  });
  const out = [well(c.id, c.outline, lo, hi)];
  for (const k of spec.stairs ?? []) {
    if (!k.well || off(c.outline, k.at.at) >= 0.5 || off(c.outline, k.to.at) >= 0.5) continue;
    if (k.well[0].every((q) => off(c.outline, q) < 0.1)) continue;
    out.push(well(`${c.id}-${out.length}`, k.well, Math.min(k.at.y, k.to.y), Math.max(k.at.y, k.to.y) + 2.5));
  }
  for (const r of drumHalls(spec)) out.push({ r, level: r.level, lo: r.y - 0.5, hi: r.y + r.h, hall: true });
  return out;
}
