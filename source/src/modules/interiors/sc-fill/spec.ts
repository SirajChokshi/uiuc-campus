
import type { XZ } from '../../../core/data.ts';
import { readMore, type More } from './more-spec.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((q): q is Obj => !!q && typeof q === 'object') : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const strs = (v: unknown) => [v].flat().map(str).filter(Boolean);
const is2 = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && fin(v[0]) && fin(v[1]);
const nums = (v: unknown) => [v].flat().filter(fin);
const within = (v: unknown, lo: number, hi: number) => (fin(v) ? Math.min(hi, Math.max(lo, v)) : undefined);

export const STYLES = ['classic', 'modern', 'warm', 'institutional'] as const;
export const SHAPES = ['flat', 'grid', 'beams', 'coffers', 'open'] as const;
export const PRESETS = ['office', 'classroom', 'living', 'lobby', 'bedroom', 'kitchen', 'bath', 'corridor', 'meeting', 'lounge', 'dining', 'library', 'worship', 'shop', 'clinical', 'sport', 'utility', 'moody'] as const;
type One<T extends readonly string[]> = T[number];
const one = <T extends readonly string[]>(all: T, v: unknown): One<T> | undefined => (all.includes(v as string) ? (v as One<T>) : undefined);

export function colour(v: unknown): number | undefined {
  if (fin(v)) return v >= 0 && v <= 0xffffff ? Math.round(v) : undefined;
  const s = str(v).replace(/^#/, '');
  if (/^[0-9a-f]{6}$/i.test(s)) return parseInt(s, 16);
  return /^[0-9a-f]{3}$/i.test(s) ? parseInt([...s].map((c) => c + c).join(''), 16) : undefined;
}

export interface Skin { mat?: string; colour?: number }
export interface Light { preset?: One<typeof PRESETS>; kelvin?: number; level?: number; daylight?: number }
export interface Dress {
  floor?: Skin; wall?: Skin;
  ceiling?: Skin & { shape?: One<typeof SHAPES> };
  wainscot?: (Skin & { height?: number; cap?: number }) | null;
  accent?: Skin | null;
  trim?: number; frame?: number; frieze?: number | null;
  light?: Light;
}
export interface Rule extends Dress { kinds: string[]; floors: number[]; rooms: string[] }
export interface Change { id: string; kind?: string; name?: string; close?: boolean }
export interface Fill {
  floors: number[];
  names: Map<number, string>;
  levels: Map<number, number>;
  style?: One<typeof STYLES>;
  base: Dress;
  looks: Rule[];
  rooms: Change[];
  tenants: boolean;
  more?: More;
}

function skin(v: unknown): Skin | undefined {
  if (typeof v === 'string') { const c = v.startsWith('#') ? colour(v) : undefined; return c !== undefined ? { colour: c } : str(v) ? { mat: str(v).toLowerCase() } : undefined; }
  const o = obj(v), mat = str(o.mat).toLowerCase() || undefined, c = colour(o.color ?? o.colour);
  return mat || c !== undefined ? { mat, colour: c } : undefined;
}
const warmth = (c: number | undefined) => (c === undefined ? undefined : Math.min(6500, Math.max(2200, 6500 - (((c >> 16) & 255) - (c & 255)) * 40)));
function light(v: unknown): Light | undefined {
  if (typeof v === 'string' && v.startsWith('#')) { const kelvin = warmth(colour(v)); return kelvin ? { kelvin } : undefined; }
  if (typeof v === 'string') { const preset = one(PRESETS, v); return preset && { preset }; }
  const o = obj(v), l: Light = { preset: one(PRESETS, o.preset), kelvin: within(o.kelvin, 2200, 6500) ?? warmth(colour(o.color ?? o.colour)), level: within(o.level, 0.5, 1.6), daylight: within(o.daylight, 0, 2) };
  return Object.values(l).some((q) => q !== undefined) ? l : undefined;
}
const clean = <T extends object>(o: T): T => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]; return o; };

function dress(o: Obj): Dress {
  const c = obj(o.ceiling), shape = one(SHAPES, c.shape) ?? one(SHAPES, o.ceiling), cs = one(SHAPES, o.ceiling) ? undefined : skin(o.ceiling);
  const w = obj(o.wainscot), ws = skin(o.wainscot);
  return clean<Dress>({
    floor: skin(o.floor), wall: skin(o.wall),
    ceiling: cs || shape ? { ...cs, ...(shape && { shape }) } : undefined,
    wainscot: o.wainscot === null || o.wainscot === false ? null : ws && clean({ ...ws, height: within(w.height, 0.4, 2.4), cap: colour(w.cap) }),
    accent: o.accent === null || o.accent === false ? null : skin(o.accent),
    trim: colour(o.trim), frame: colour(o.frame), frieze: o.frieze === null || o.frieze === false ? null : colour(o.frieze),
    light: light(o.light),
  });
}

function floorsOf(f: Obj) {
  const out = new Map<number, string>();
  for (const q of Array.isArray(f.floors) ? f.floors : []) {
    if (fin(q)) out.set(q, out.get(q) ?? '');
    else if (fin(obj(q).level)) out.set(obj(q).level as number, str(obj(q).name));
  }
  for (const q of list(f.plan)) if (fin(q.level) && Array.isArray(q.rooms) && q.rooms.length && !out.has(q.level)) out.set(q.level, str(q.name));
  return new Map([...out].sort((a, b) => a[0] - b[0]));
}

function levelsOf(f: Obj) {
  const out = new Map<number, number>();
  for (const [k, v] of Object.entries(obj(f.levels))) if (fin(+k) && fin(v)) out.set(+k, v);
  return out;
}
export const genLevel = (fill: Fill, level: number) => fill.levels.get(level) ?? level;

export function readFill(raw: unknown): Fill | null {
  const f = obj(obj(raw).fill), floors = floorsOf(f);
  if (!floors.size) return null;
  const more = readMore(f);
  return {
    ...(more && { more }),
    floors: [...floors.keys()], names: new Map([...floors].filter(([, n]) => n)), levels: levelsOf(f),
    style: one(STYLES, f.style), base: dress(f), tenants: f.tenants === true,
    looks: list(f.looks).map((o) => ({ ...dress(o), kinds: strs(o.kinds).map((k) => k.toLowerCase()), floors: nums(o.floors), rooms: strs(o.rooms) })),
    rooms: list(f.rooms).flatMap((o) => strs(o.id).flatMap((id): Change[] => (o.close === true ? [{ id, close: true }] : str(o.kind) || str(o.name) ? [clean({ id, kind: str(o.kind) || undefined, name: str(o.name) || undefined })] : []))),
  };
}

const expanded = new WeakMap<object, Obj[]>();

export function fillLinks(raw: unknown): Obj[] {
  const s = obj(raw), f = obj(s.fill);
  if ((!Array.isArray(f.floors) && !Array.isArray(f.plan)) || s.doors === 'inner') return [];
  const hit = expanded.get(s);
  if (hit) return hit;
  const open = [...floorsOf(f).keys()], held = new Set(list(s.levels).map((l) => l.level).filter(fin)), out: Obj[] = [];
  const map = levelsOf(f), gen = (n: number) => map.get(n) ?? n, taken = new Set([...held].map(gen));
  const add = (k: Obj, id: string, kind: string, from: number, to: number) => {
    if (!held.has(from) || !open.includes(to) || !is2(k.at)) return;
    const at = k.at;
    if (kind === 'elevator' && out.some((o) => o.kind === kind && o.from === from && o.to === to && Math.hypot((o.at as XZ)[0] - at[0], (o.at as XZ)[1] - at[1]) < 4)) return;
    const a = obj(k.arrive);
    out.push(clean({ id, kind, mode: 'leave', from, to, at: k.at, y: fin(k.y) ? k.y : undefined, yaw: fin(k.yaw) ? k.yaw : 0, label: str(k.label) || undefined, back: str(k.back) || undefined,
      arrive: is2(a.at) ? clean({ at: a.at, y: k.walk && fin(a.y) ? a.y : undefined, yaw: fin(a.yaw) ? a.yaw : undefined }) : undefined, walk: k.walk || undefined }));
  };
  const own = list(s.links).filter((k) => k.kind === 'elevator' && k.mode !== 'leave' && k.mode !== 'connect');
  const start = (k: Obj) => (fin(k.from) ? k.from : k.level);
  const near = (p: unknown, q: unknown) => is2(p) && is2(q) && Math.hypot(p[0] - q[0], p[1] - q[1]) < 4;
  const stemOf = (id: unknown) => str(id).replace(/[\W_]*(m|n|-)?\d+$/, '');
  const tag = (n: number) => (n < 0 ? `m${-n}` : `${n}`);
  const stopsOf = (seed?: Obj) => {
    const stops: Obj[] = [], bank = new Set<Obj>();
    if (seed) {
      bank.add(seed);
      for (let n = 0; n !== bank.size;) { n = bank.size; for (const k of own) if (!bank.has(k) && [...bank].some((o) => (start(o) === start(k) && near(o.at, k.at)) || (o.to === start(k) && near(obj(o.arrive).at, k.at)) || (k.to === start(o) && near(obj(k.arrive).at, o.at)) || (stemOf(k.id) && stemOf(k.id) === stemOf(o.id)))) bank.add(k); }
    }
    const mine = seed ? own.filter((k) => bank.has(k)) : own;
    for (const k of mine) { const level = start(k); if (fin(level) && is2(k.at) && !stops.some((q) => q.level === level)) stops.push({ level, at: k.at, y: k.y, yaw: k.yaw }); }
    for (const k of mine) { const a = obj(k.arrive); if (fin(k.to) && is2(a.at) && !stops.some((q) => q.level === k.to)) stops.push({ level: k.to, at: a.at, y: a.y, yaw: (fin(a.yaw) ? a.yaw : 0) + Math.PI }); }
    return stops;
  };
  const ways = list(f.ways);
  ways.forEach((k, i) => {
    const from = start(k);
    if (!fin(from)) return;
    const kind = k.kind === 'stairs' || k.kind === 'elevator' || k.kind === 'ramp' ? k.kind : 'door', to = fin(k.to) ? k.to : gen(from);
    const seed = kind === 'elevator' ? own.find((o) => (start(o) === from && near(o.at, k.at)) || (o.to === from && near(obj(o.arrive).at, k.at))) : undefined;
    if (!seed) { add(k, str(k.id) || `fill${i}`, kind, from, to); return; }
    const id = `${stemOf(seed.id) || 'fill_lift'}_${tag(to)}`;
    add(k, id, kind, from, to);
    for (const q of stopsOf(seed)) {
      const n = q.level as number;
      if (n !== from && gen(n) !== to && !ways.some((w) => w.kind === 'elevator' && start(w) === n && w.to === to) && !out.some((o) => o.id === id && o.from === n)) add({ ...q, arrive: k.arrive }, id, kind, n, to);
    }
  });
  [f.elevators].flat().filter((e) => e === true || (e && typeof e === 'object')).map(obj).forEach((e, i) => {
    const given = list(e.stops).filter((q) => fin(q.level) && is2(q.at)), stops = given.length ? given : stopsOf();
    const stem = str(e.id) || stemOf(own[0]?.id) || `fill_lift${i}`;
    const serve = Array.isArray(e.serve) ? nums(e.serve) : open.filter((n) => !taken.has(n));
    for (const q of stops) for (const to of serve) if (to !== gen(q.level as number)) add({ ...q, label: undefined, back: q.back ?? e.back, arrive: e.arrive }, `${stem}_${tag(to)}`, 'elevator', q.level as number, to);
  });
  expanded.set(s, out);
  return out;
}

export function withFill<T extends Obj>(s: T): T {
  const more = fillLinks(s);
  return more.length ? { ...s, scope: 'partial', links: [...(Array.isArray(s.links) ? s.links : []), ...more] } : s;
}

const specs = new WeakMap<object, Fill>();
export const fillOf = (spec: object | null | undefined): Fill | undefined => (spec ? specs.get(spec) : undefined);
export const setFill = (spec: object, f: Fill) => { specs.set(spec, f); };
export function adoptFill(spec: object, raw: unknown) {
  const f = fillLinks(raw).length ? readFill(raw) : null;
  if (f) { setFill(spec, f); if (obj(raw).doors === 'own') tenants.add(spec); }
}
export const resumesOn = (spec: object, level: number) => !!specs.get(spec)?.floors.includes(level);
export const stopOf = (spec: object, k: { leave: boolean; to: { level: number } }) => { const f = k.leave ? undefined : specs.get(spec); return f ? genLevel(f, k.to.level) : k.to.level; };
export const floorOf = (spec: object, level: number) => specs.get(spec)?.levels.get(level) ?? level;
const tenants = new WeakSet<object>();
export const unfitted = (heroes: { has(id: string): boolean; of?(id: string): readonly { spec: object; broken?: boolean }[] }, id: string) => heroes.has(id) && !heroes.of?.(id).some((h) => !h.broken && specs.has(h.spec) && !tenants.has(h.spec));
