import type { XZ, Polygon } from '../../../core/data.ts';
import { area, inPoly, inRing, rectOf, overlaps, polyArea } from '../geom.ts';
import { fittingOf } from '../hero-site.ts';
import type { HeroLevel, HeroRoom, HeroSpec } from '../hero-spec.ts';
import { drumCore, drumWells } from './tall-core.ts';
import { hasRake, noteRake, rakeOf, readRakes } from './tall-rake.ts';
import { coreDoor, coresOf } from './staircore-spec.ts';
import { skyOn } from './tall-sky.ts';
import { LEAST_RISE } from './walkstair-dips.ts';
import { CLEAR } from './walkstair-fit.ts';
import { beyond, landingOf, type WalkStair } from './walkstair-spec.ts';

const OVER = 0.5;
const PAST = 0.5;
const STOREY = 5;
export const SLAB = 1;

export interface Tall { r: HeroRoom; level: number; lo: number; hi: number; up: boolean; sky?: boolean; drum?: boolean; hall?: boolean; of?: HeroRoom }
export const roomOfTall = (t: Tall) => t.of ?? t.r;
type Gen = (n: number) => number;
const same: Gen = (n) => n;

const sized = (r: HeroRoom) => Number.isFinite(r.y) && Number.isFinite(r.h);
const loOf = (r: HeroRoom) => Math.min(r.y, r.spot?.y ?? r.y), hiOf = (r: HeroRoom) => r.y + r.h;

function ceilingOf(levels: readonly HeroLevel[], l: HeroLevel) {
  const next = levels.filter((q) => q.y > l.y + 1).sort((a, b) => a.y - b.y)[0];
  const tops = l.rooms.filter(sized).map((r) => [hiOf(r), r.area]).sort((a, b) => a[0] - b[0]), all = tops.reduce((s, q) => s + q[1], 0);
  let sum = 0, mid = l.y + l.h;
  for (const [t, a] of tops) { sum += a; if (sum >= all / 2) { mid = t; break; } }
  return Math.min(mid, next ? next.y : Infinity);
}

const KEPT = new Set(['int_siebel_cs', 'int_ncsa']);
export const keptAsIs = (spec: { id?: string }) => KEPT.has(spec.id ?? '') && !drumCore(spec);

type TallSpec = Pick<HeroSpec, 'levels'> & { id?: string; windows?: HeroSpec['windows']; stairs?: HeroSpec['stairs']; hops?: HeroSpec['hops'] };
const WHOLE = /stair|ramp|escalator|elevator|lift|shaft|atrium|void|court|pool/i;
const RISE = 1.5;

function sunken(spec: TallSpec) {
  if (keptAsIs(spec)) return [];
  const cores = new Set(coresOf(spec).flatMap((c) => c.rooms));
  return spec.levels.flatMap((l) => l.rooms.filter((r) => sized(r) && loOf(r) < l.y - PAST && !cores.has(r) && !WHOLE.test(`${r.room.kind} ${r.room.name ?? ''}`))
    .map((r) => ({ r, l, lo: loOf(r), hi: hiOf(r), top: l.y + RISE })));
}

export const mayRake = (spec: TallSpec) => sunken(spec).some(({ l }) => l.level > Math.min(...spec.levels.map((q) => q.level)) || l.level >= 0);

export function noteRakes(spec: TallSpec, v: ArrayLike<number>, i: ArrayLike<number>) {
  const list = sunken(spec);
  if (!list.length) return;
  noteRake(spec, v, i);
  readRakes(spec, list.map((q) => ({ ...q, below: spec.levels.filter((l) => l.level < q.l.level).flatMap((l) => l.rooms)
    .filter((r) => sized(r) && overlaps(r.box, q.r.box)).map((r) => ({ poly: r.room.polygon, hi: hiOf(r) })) })));
}

function rakeOver(spec: TallSpec, l: HeroLevel, r: HeroRoom, y: number, h: number) {
  if (!hasRake(spec)) return null;
  const lo = loOf(r), hi = hiOf(r), clear = Math.max(y + h - OVER, y + LEAST_RISE);
  const held = [
    ...(fittingOf(spec as HeroSpec)?.hollows ?? []).filter((q) => q.y >= lo - PAST && q.y < clear).map((q) => q.poly),
    ...(spec.stairs ?? []).filter((k) => k.well && Math.min(k.at.y, k.to.y) < clear && Math.max(k.at.y, k.to.y) > y).map((k) => k.well!),
    ...coresOf(spec).filter((c) => c.lo < clear && c.hi > y).map((c) => c.outline),
  ].filter((p) => overlaps(rectOf(p[0]), r.box));
  return rakeOf(spec, r, lo, hi, l.y + RISE, clear, held);
}

export function deepOver(spec: TallSpec, l: HeroLevel, r: HeroRoom, level: number, y: number, h: number, gen: Gen = same): Polygon[] | null {
  if (!hasRake(spec) || gen(l.level) <= level || !sized(r)) return null;
  const lo = loOf(r);
  if (lo >= l.y - PAST || Math.min(hiOf(r), y + h) - Math.max(lo, y) <= OVER) return null;
  return rakeOver(spec, l, r, y, h)?.deep ?? null;
}

export function rakesOn(spec: TallSpec, level: number, y: number, h: number, gen: Gen = same): { id: string; name: string; poly: Polygon; lo: number }[] {
  if (!hasRake(spec)) return [];
  return sunken(spec).filter(({ l, lo, hi }) => gen(l.level) > level && Math.min(hi, y + h) - Math.max(lo, y) > OVER)
    .flatMap(({ r, l }) => (rakeOver(spec, l, r, y, h)?.over ?? []).map((q) => ({ id: r.room.id, name: r.room.name || r.room.id, poly: q.poly, lo: q.lo })));
}

export function tallOn(spec: TallSpec, level: number, y: number, h: number, gen: Gen = same): Tall[] {
  const out: Tall[] = [];
  if (keptAsIs(spec)) return out;
  for (const l of spec.levels) {
    const n = gen(l.level);
    if (n === level) continue;
    const up = n < level, top = ceilingOf(spec.levels, l);
    for (const r of l.rooms) {
      if (!sized(r)) continue;
      const lo = loOf(r), hi = hiOf(r);
      if (Math.min(hi, y + h) - Math.max(lo, y) <= OVER) continue;

      const beside = up && Math.abs(l.y - y) <= OVER && lo <= y + OVER;
      if (!beside && (up ? hi <= top + PAST && hi - l.y <= STOREY : lo >= l.y - PAST)) continue;
      const rake = up ? null : rakeOver(spec, l, r, y, h);
      if (rake) for (const polygon of rake.deep) out.push({ r: { ...r, room: { ...r.room, polygon }, box: rectOf(polygon[0]), area: polyArea(polygon) }, level: l.level, lo, hi, up, of: r });
      else out.push({ r, level: l.level, lo, hi, up });
    }
  }
  const drum = drumWells(spec);
  for (const w of skyOn(spec, level, y, h, gen)) out.push({ ...w, up: true, sky: true });
  if (drum.length) {
    for (const t of out) t.drum = true;
    for (const w of drum) if (w.hall ? level === gen(w.level) : y < w.hi - OVER && y + h > w.lo + OVER && level >= gen(w.level)) out.push({ ...w, up: true, drum: true });
  }
  return out;
}

export function underSlab(spec: Pick<HeroSpec, 'levels'> & { id?: string }, level: number, y: number, gen: Gen = same): Tall[] {
  const out: Tall[] = [];
  if (keptAsIs(spec)) return out;
  for (const l of spec.levels) {
    if (gen(l.level) >= level) continue;
    for (const r of l.rooms) {
      if (!sized(r)) continue;
      const lo = loOf(r), hi = hiOf(r);
      if (hi > y - SLAB + 0.01 && lo < y) out.push({ r, level: l.level, lo, hi, up: true });
    }
  }
  return out;
}

function share(ring: XZ[], t: Tall) {
  const b = rectOf(ring);
  let all = 0, hit = 0;
  for (let i = 0; i < 12; i++) for (let j = 0; j < 12; j++) {
    const x = b.x0 + ((i + 0.5) * (b.x1 - b.x0)) / 12, z = b.z0 + ((j + 0.5) * (b.z1 - b.z0)) / 12;
    if (!inRing(ring, x, z)) continue;
    all++;
    if (inPoly(t.r.room.polygon, x, z)) hit++;
  }
  return all ? hit / all : 0;
}

export function ownWell(w: Pick<WalkStair, 'well'>, t: Tall) {
  if (t.sky) return false;
  const s = share(w.well, t);
  return s > 0.5 && (/stair|ramp/i.test(`${t.r.room.kind} ${t.r.room.name ?? ''}`) || t.r.area < 2.5 * s * Math.abs(area(w.well))) && t.r.area < 4 * Math.abs(area(w.well));
}

export function landingIn(w: Pick<WalkStair, 'at' | 'n' | 'width' | 'landing' | 'well' | 'level'> & { hop?: WalkStair['hop'] }, tall: readonly Tall[]): Tall | null {
  const core = w.level ? coreDoor(w.hop)?.core : undefined;
  if (w.level && !core) return null;
  const land = landingOf(w), [x, z] = beyond(w, Math.min(1, w.landing / 2));
  let worst: Tall | null = null, most = 0;
  for (const t of tall) {
    if (core ? core.rooms.includes(roomOfTall(t)) : ownWell(w, t)) continue;
    const s = share(land, t), mid = inPoly(t.r.room.polygon, x, z);
    if ((s > 1 - CLEAR || mid) && s + +mid > most) { worst = t; most = s + +mid; }
  }
  return worst;
}

export function landingWhy(t: Tall, oy: number) {
  const f = (v: number) => (v - oy).toFixed(1);
  if (t.sky) return `the landing lies over the ${t.r.room.name} (${t.r.room.id}) of authored level ${t.level} at y ${f(t.lo)}; move the landing clear of that skylight`;
  return `the landing lies inside ${t.r.room.name || t.r.room.kind} (${t.r.room.id}) of authored level ${t.level}, which reaches from y ${f(t.lo)} to ${f(t.hi)}; move the landing out of that room`;
}
