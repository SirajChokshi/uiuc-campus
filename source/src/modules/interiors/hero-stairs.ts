import type { Polygon, XZ } from '../../core/data.ts';
import { yawForward } from '../../core/geo.ts';
import { edgeDist, inPoly, segDist } from './geom.ts';
import { draws } from './hero-parts-plan.ts';
import type { HeroLevel, HeroSpec, Place } from './hero-spec.ts';

export interface HeroStair { at: Place; to: Place; well?: Polygon }

const STAIR_ROOM = /stair|steps|ramp/i;

export function offStair(s: HeroSpec, k: HeroStair, x: number, z: number) {
  if (k.well) return inPoly(k.well, x, z) ? 0 : edgeDist(k.well, x, z);
  const [a, b] = k.at.y < k.to.y ? [k.at, k.to] : [k.to, k.at];
  const rise = b.y - a.y, run = Math.hypot(b.at[0] - a.at[0], b.at[1] - a.at[1]);
  let d = Math.max(0, segDist(x, z, a.at, b.at).d - 1);
  if (run < rise * 1.2) {
    const [fx, fz] = yawForward(k.at.yaw), reach = Math.min(8, rise * 0.9);
    for (const e of [a, b]) d = Math.min(d, Math.max(0, segDist(x, z, e.at, [e.at[0] + fx * reach, e.at[1] + fz * reach]).d - 1));
  }
  if (d > 0 && d < 8) for (const l of s.levels) {
    if (l.level !== a.level && l.level !== b.level) continue;
    for (const r of l.rooms) {
      if (r.area > 150 || !STAIR_ROOM.test(`${r.room.kind} ${r.room.name ?? ''}`) || !inPoly(r.room.polygon, x, z)) continue;
      if ([a, b].some((e) => inPoly(r.room.polygon, ...e.at) || edgeDist(r.room.polygon, ...e.at) < 1.5)) return 0;
    }
  }
  return d;
}

export function climbed(k: HeroStair, level: number, y: number) {
  const [from, to] = k.at.level === level ? [k.at, k.to] : [k.to, k.at];
  return to.y >= from.y ? y - from.y : from.y - y;
}

export const joins = (k: HeroStair, a: number, b: number) => (k.at.level === a && k.to.level === b) || (k.at.level === b && k.to.level === a);

export function joinStairs(s: HeroSpec): HeroStair[] {
  const apart: HeroStair[] = [], level = (n: number) => s.levels.find((l) => l.level === n);
  const told = new Set(s.levels.filter((l) => l.sees));
  const show = (l: HeroLevel, q: HeroLevel) => {
    l.sees ??= s.levels.filter((o) => o !== l && draws(s, l, o)).map((o) => o.level);
    if (!l.sees.includes(q.level)) l.sees.push(q.level);
  };
  for (const k of s.stairs) {
    const a = level(k.at.level), b = level(k.to.level);
    if (!a || !b) continue;
    const ab = draws(s, a, b), ba = draws(s, b, a);
    if (!ab && !ba && told.has(a) && told.has(b)) { apart.push(k); continue; }
    if (!ab) show(a, b);
    if (!ba) show(b, a);
  }
  return apart;
}

export function passed(s: HeroSpec, was: HeroLevel, q: HeroLevel, x: number, y: number, z: number): HeroLevel | null {
  let end: HeroLevel | null = null;
  for (const k of s.stairs) {
    const [from, to] = k.at.level === was.level ? [k.at, k.to] : [k.to, k.at];
    if (from.level !== was.level) continue;
    if (to.level === q.level) { if (offStair(s, k, x, z) < 1) return null; continue; }
    const far = s.levels.find((l) => l.level === to.level);
    if (!far || (q.y - was.y) * (q.y - far.y) >= 0 || offStair(s, k, x, z) > 0.5) continue;
    const [lo, hi] = from.y < to.y ? [from, to] : [to, from];
    if (y < lo.y - 0.3 || y > hi.y + 0.3) continue;
    const upper = lo === from ? far : was, lower = lo === from ? was : far;
    end = y >= hi.y - (was === upper ? 0.8 : 0.45) ? upper : lower;
  }
  return end;
}

export function landed(s: HeroSpec, was: HeroLevel, now: HeroLevel, x: number, y: number, z: number): HeroLevel | null {
  for (const k of s.stairs) {
    const [lo, hi] = k.at.y < k.to.y ? [k.at, k.to] : [k.to, k.at];
    if (lo.level !== now.level || (was.level !== lo.level && was.level !== hi.level)) continue;
    if (hi.y - lo.y < 1.2 || y < hi.y - (was.level === hi.level ? 0.8 : 0.45) || y > hi.y + 1) continue;
    if (Math.hypot(x - hi.at[0], z - hi.at[1]) > (was.level === hi.level ? 4 : 1.5)) continue;
    return s.levels.find((l) => l.level === hi.level) ?? null;
  }
  return null;
}

const outwards = new WeakMap<HeroStair[], HeroStair[]>();
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const xzOf = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && v.every(num);

export function noteOnward(s: HeroSpec, links: Record<string, unknown>[], xz: (p: XZ) => XZ, y0: number, off: (n: number) => number) {
  const out: HeroStair[] = [];
  for (const k of links) {
    const a = (k.arrive ?? {}) as Record<string, unknown>, from = num(k.from) ? k.from : k.level, l = s.levels.find((q) => q.level === from);
    if (!k.walk || !l || !xzOf(k.at) || !xzOf(a.at) || !num(a.y) || (k.mode !== undefined && k.mode !== 'leave')) continue;
    const y = (num(k.y) ? k.y + y0 + off(l.level) : l.y), w = (k.walk as { well?: unknown }).well;
    const well = Array.isArray(w) && w.length >= 3 && w.every(xzOf) ? [w.map(xz)] : undefined;
    out.push({ at: { at: xz(k.at), y, yaw: num(k.yaw) ? k.yaw : 0, level: l.level }, to: { at: xz(a.at), y: a.y + y0 + off(l.level), yaw: 0, level: l.level }, ...(well && { well }) });
  }
  if (out.length) outwards.set(s.stairs, out);
}

export function onward(s: HeroSpec, level: number, p: { x: number; y: number; z: number }) {
  return !!outwards.get(s.stairs)?.some((k) => {
    if (k.at.level !== level) return false;
    const up = climbed(k, level, p.y);
    return up > 0.12 && up < Math.abs(k.to.y - k.at.y) + 1 && (offStair(s, k, p.x, p.z) < 1 || Math.hypot(p.x - k.to.at[0], p.z - k.to.at[1]) < 4);
  });
}
