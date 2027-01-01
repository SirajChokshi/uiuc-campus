
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { inRing } from '../geom.ts';
import type { Authored } from './walkstair-lid.ts';
import type { HeroHop, HeroSpec } from '../hero-spec.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const is2 = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && fin(v[0]) && fin(v[1]);
const within = (v: unknown, lo: number, hi: number, d: number) => (fin(v) ? Math.min(hi, Math.max(lo, v)) : d);

const RISE = 1, WELL = 4;
export const PAST = 0.2;

export interface WalkStair {
  hop: HeroHop;
  at: XZ;
  readonly y: number;
  n: XZ;
  yaw: number;
  up: boolean;
  width: number; height: number; landing: number;
  well: XZ[];
  rails: boolean;
  hide: string[];
  level?: boolean;
  rooms?: () => Authored[];
}

const stairs = new WeakMap<object, WalkStair>();
const INSIDE = 1;
export const walkOf = (k: HeroHop | null | undefined): WalkStair | undefined => (k ? stairs.get(k) : undefined);
export const walksOf = (spec: Pick<HeroSpec, 'hops'>): WalkStair[] => spec.hops.flatMap((k) => stairs.get(k) ?? []);

export const beyond = (w: Pick<WalkStair, 'at' | 'n'>, ahead: number, side = 0): XZ => [w.at[0] + w.n[0] * ahead - w.n[1] * side, w.at[1] + w.n[1] * ahead + w.n[0] * side];
export const aheadOf = (w: Pick<WalkStair, 'at' | 'n'>, x: number, z: number) => (x - w.at[0]) * w.n[0] + (z - w.at[1]) * w.n[1];
export const sideOf = (w: Pick<WalkStair, 'at' | 'n'>, x: number, z: number) => (z - w.at[1]) * w.n[0] - (x - w.at[0]) * w.n[1];

export function landingOf(w: Pick<WalkStair, 'at' | 'n' | 'width' | 'landing'>, pad = 0): XZ[] {
  const h = w.width / 2 + pad;
  return [beyond(w, 0, -h), beyond(w, 0, h), beyond(w, w.landing, h), beyond(w, w.landing, -h)];
}

export const asksWalk = (k: Obj) => k.walk !== undefined && k.walk !== null && k.walk !== false;
const KNOWN = ['width', 'height', 'well', 'landing', 'rails', 'hide'];
const SIZES = { width: [0.9, 6, 1.6], height: [2.1, 6, 2.6], landing: [1.2, 5, 2] } as const;
export const SAME = 0.02;
export const agree = (a: number, b: number) => Math.abs(a - b) < SAME;

const refusals = new WeakMap<object, string>(), corrections = new WeakMap<object, string[]>();
export const walkRefusal = (k: HeroHop) => refusals.get(k);
export const walkNotes = (k: HeroHop): readonly string[] => corrections.get(k) ?? [];
export const refuseWalk = (k: HeroHop, why: string) => { refusals.set(k, why); };
export function shareRooms(walks: WalkStair[], all: (() => Authored[])[]) { const rooms = () => all.flatMap((f) => f()); for (const w of walks) w.rooms = rooms; }

function readDoor(k: Obj, hop: HeroHop, no: (why: string) => null): WalkStair | null {
  const w = obj(k.walk), a = obj(k.arrive), notes: string[] = [];
  const to = Array.isArray(a.at) && a.at.length === 3 ? a.at[1] : a.y, from = Array.isArray(k.at) && k.at.length === 3 ? k.at[1] : k.y;
  if (fin(to) && fin(from) && !agree(to, from)) return no('arrive.y must equal y on a doorway');
  if (!fin(k.yaw) && !fin(a.yaw)) return no('yaw is required');
  const size = (n: keyof typeof SIZES, d: number) => {
    const [lo, hi] = SIZES[n], v = w[n], got = within(v, lo, hi, d);
    if (v !== undefined && got !== v) notes.push(`walk.${n} must be ${lo} to ${hi} m, so the engine uses ${got}`);
    return got;
  };
  const width = size('width', within(k.width, 0.9, 6, 1.2)), height = size('height', 2.3), landing = size('landing', 1.8);
  if (w.hide !== undefined && !(Array.isArray(w.hide) && w.hide.every((s) => typeof s === 'string'))) notes.push('walk.hide must be a list of node names');
  const unknown = Object.keys(w).filter((q) => !KNOWN.includes(q));
  if (unknown.length) notes.push(`unknown walk fields: ${unknown.join(', ')}`);
  const frame = { at: hop.to.at, n: yawForward(hop.to.yaw) }, h = width / 2;
  const out: WalkStair = {
    hop, ...frame, yaw: hop.to.yaw, up: true, width, height, landing, level: true, rails: false,
    well: [beyond(frame, 0, -h), beyond(frame, 0, h), beyond(frame, -INSIDE, h), beyond(frame, -INSIDE, -h)],
    hide: Array.isArray(w.hide) ? w.hide.filter((s): s is string => typeof s === 'string' && !!s) : [],
    get y() { return hop.at.y; },
  };
  stairs.set(hop, out);
  if (notes.length) corrections.set(hop, notes);
  return out;
}

export function readWalk(k: Obj, hop: HeroHop, origin: readonly number[], fromLevel: number, doorway = false): WalkStair | null {
  const no = (why: string) => { refuseWalk(hop, why); return null; };
  if (!asksWalk(k)) return null;
  if (!k.walk || (k.walk !== true && typeof k.walk !== 'object')) return no('walk is neither true nor an object');
  if (doorway && hop.to.level === fromLevel) return readDoor(k, hop, no);
  if (hop.kind !== 'stairs' && hop.kind !== 'ramp') return no('kind must be stairs or ramp');
  const w = obj(k.walk), a = obj(k.arrive), at = a.at;
  const to = Array.isArray(at) && at.length === 3 ? at[1] : a.y;
  const from = Array.isArray(k.at) && k.at.length === 3 ? k.at[1] : k.y;
  if (!fin(to) || !fin(a.yaw) || !hop.exact) return no('arrive.at, arrive.y and arrive.yaw are required');
  if (!fin(from)) return no('y is required');
  if (hop.to.level === fromLevel) return no('to must be another level');
  const rise = to - from;
  if (Math.abs(rise) < RISE || rise > 0 !== hop.to.level > fromLevel) return no(`arrive.y must be at least ${RISE} m ${hop.to.level > fromLevel ? 'above' : 'below'} y`);
  const notes: string[] = [];
  const size = (n: keyof typeof SIZES) => {
    const [lo, hi, d] = SIZES[n], v = w[n], got = within(v, lo, hi, d);
    if (v !== undefined && v !== got) notes.push(`walk.${n} must be ${lo} to ${hi} m, so the engine uses ${got}`);
    return got;
  };
  const width = size('width'), height = size('height'), landing = size('landing'), n = yawForward(a.yaw), c: XZ = [hop.to.at[0], hop.to.at[1]];
  const frame = { at: c, n };
  let well: XZ[] = [beyond(frame, 0, -width / 2), beyond(frame, 0, width / 2), beyond(frame, -WELL, width / 2), beyond(frame, -WELL, -width / 2)];
  if (w.well !== undefined) {
    const list = Array.isArray(w.well) && Array.isArray(w.well[0]) && Array.isArray((w.well[0] as unknown[])[0]) ? (w.well[0] as unknown[]) : w.well;
    if (!Array.isArray(list) || list.length < 3 || !list.every(is2)) return no('walk.well must be four corners');
    if (list.length !== 4) notes.push('walk.well should be four corners');
    const given = list.map((p): XZ => [p[0] + origin[0], p[1] + origin[2]]);
    if (given.some((p) => aheadOf(frame, p[0], p[1]) > 0.05)) notes.push('walk.well reaches past the crossing, so the engine cuts it off there');
    well = given.map((p) => beyond(frame, Math.min(0, aheadOf(frame, p[0], p[1])), sideOf(frame, p[0], p[1])));
    if (!well.some((p) => aheadOf(frame, p[0], p[1]) < -0.5)) return no('walk.well must reach at least 0.5 m behind the crossing');
  }
  if (w.rails !== undefined && typeof w.rails !== 'boolean') notes.push('walk.rails must be true or false, so the engine uses true');
  if (w.hide !== undefined && !(Array.isArray(w.hide) && w.hide.every((s) => typeof s === 'string'))) notes.push('walk.hide must be a list of node names');
  if (Array.isArray(k.walk)) notes.push('walk should be true or an object');
  if (!fin(k.yaw)) notes.push('yaw is missing');
  const unknown = Object.keys(w).filter((q) => !KNOWN.includes(q));
  if (unknown.length) notes.push(`unknown walk fields: ${unknown.join(', ')}`);
  const out: WalkStair = {
    hop, at: c, n, yaw: a.yaw, up: rise > 0, width, height, landing, well,
    rails: w.rails !== false, hide: Array.isArray(w.hide) ? w.hide.filter((s): s is string => typeof s === 'string' && !!s) : [],
    get y() { return hop.at.y + rise; },
  };
  stairs.set(hop, out);
  if (notes.length) corrections.set(hop, notes);
  return out;
}

export function sideAfter(w: WalkStair, side: 'authored' | 'generated', p: { x: number; y: number; z: number }): 'authored' | 'generated' {
  const a = aheadOf(w, p.x, p.z), s = Math.abs(sideOf(w, p.x, p.z));
  if (side === 'authored') return Math.abs(p.y - w.y) < 0.8 && s < w.width / 2 + 0.4 && a > PAST && a < w.landing + 3 ? 'generated' : side;
  if (w.level) return a < -PAST && a > -INSIDE - 0.5 && s < w.width / 2 + 0.4 && Math.abs(p.y - w.y) < 0.8 ? 'authored' : side;
  if (a > -PAST || (!inRing(w.well, p.x, p.z) && (s > w.width / 2 + 0.4 || a < -1))) return side;
  return Math.abs(p.y - w.y) < 0.8 || (w.up ? p.y < w.y : p.y > w.y) ? 'authored' : side;
}

export function stairGap(w: WalkStair, p: { x: number; y: number; z: number }) {
  if (w.level) return Math.hypot(p.x - w.at[0], p.z - w.at[1]) + Math.abs(p.y - w.y) * 4;
  const a = w.hop.at, dx = w.at[0] - a.at[0], dz = w.at[1] - a.at[1], l = dx * dx + dz * dz;
  const t = l > 0 ? Math.min(1, Math.max(0, ((p.x - a.at[0]) * dx + (p.z - a.at[1]) * dz) / l)) : 0;
  const dy = Math.max(0, Math.min(a.y, w.y) - p.y, p.y - Math.max(a.y, w.y));
  const foot = Math.hypot(p.x - a.at[0], p.z - a.at[1]) + Math.abs(p.y - a.y) * 3;
  const on = inRing(w.well, p.x, p.z) && dy === 0 && Math.abs(p.y - a.y) > 0.3 ? 0 : 1;
  return Math.min(foot, Math.hypot(p.x - a.at[0] - dx * t, p.z - a.at[1] - dz * t) + dy * 3 + on * 3);
}

const walking = new WeakSet<object>();
export const isWalking = (k: HeroHop) => walking.has(k);
export const setWalking = (k: HeroHop, on: boolean) => { if (on) walking.add(k); else walking.delete(k); };

export function byStair(w: WalkStair, p: { x: number; y: number; z: number }) {
  if (w.level) return Math.abs(p.y - w.y) < 0.4 && aheadOf(w, p.x, p.z) > -INSIDE && aheadOf(w, p.x, p.z) < w.landing + 1 && Math.abs(sideOf(w, p.x, p.z)) < w.width / 2 + 0.4;
  if (p.y < Math.min(w.hop.at.y, w.y) - 0.8 || p.y > Math.max(w.hop.at.y, w.y) + 1.5) return false;
  const a = aheadOf(w, p.x, p.z);
  return inRing(w.well, p.x, p.z) || (a > -0.5 && a < w.landing + 3 && Math.abs(sideOf(w, p.x, p.z)) < w.width / 2 + 0.5);
}
export const onWalkStair = (spec: Pick<HeroSpec, 'hops'>, p: { x: number; y: number; z: number }) => walksOf(spec).find((w) => walking.has(w.hop) && byStair(w, p));
