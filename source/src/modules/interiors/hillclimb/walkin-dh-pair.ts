
import type { AssetEntry } from '../../../core/assets.ts';
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { InteriorsEntrance } from '../api.ts';
import type { HeroExit, HeroSpec } from '../hero-spec.ts';
import { doorY } from '../threshold.ts';
import type { Fix } from './walkin-dh-fix.ts';
import { fixOf } from './walkin-dh-merge.ts';
import { seated } from './walkin-dh-seat-state.ts';
import { levelOff } from './walkin-dh-seat2-hook.ts';

export const SIDE_RISE = 0.5;
export const GUESS_RISE = 1;
export const WEIGHT = 2;
const REACH = 25;
const SPOT = 3, NUDGE = 3, SAME = 1.5;
const AT = 1.2, ON = 0.15;
const SERVES = 6;
const RISER = 0.16, MOST_STEPS = 16, PLINTH = 2.5;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pts = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(fin);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();


let extra: Record<string, Fix> = {};
export const tryPairs = (more: Record<string, Fix> = {}) => { extra = more; };
const asked = (spec: HeroSpec): Fix['exits'] => (Object.hasOwn(extra, spec.id) ? extra[spec.id].exits : seated(spec).lapsed ? undefined : seated(spec).exits ?? fixOf(spec.id)?.exits);


interface ModelDoor { model: string; ids: string[]; name: string; at: XZ; face: XZ; y?: number; b: string }
interface Model { doors: ModelDoor[]; own: string[]; inset: string; mark: string }
const models = new WeakMap<object, Model[]>();

function modelsOf(entries: Map<string, AssetEntry>): Model[] {
  let all = models.get(entries);
  if (all) return all;
  models.set(entries, (all = []));
  for (const e of entries.values()) {
    const h = obj(e?.extra?.hero), o = h.origin;
    if (!pts(o, 3) || !Array.isArray(h.doors)) continue;
    const doors = list(h.doors).flatMap((d): ModelDoor[] => {
      const p = obj(d.portal), q = pts(p.at, 3) ? p.at : null, a = pts(d.at, 3) || pts(d.at, 2) ? d.at : null;
      if (!a && !q) return [];
      const face: XZ | null = q && [q[0], q[2]], at: XZ = a ? [o[0] + a[0], o[2] + a[a.length - 1]] : face!;
      const y = q ? q[1] : a!.length === 3 ? o[1] + a![1] : undefined;
      return [{ model: e.id, ids: [str(p.id), str(d.id)].filter(Boolean), name: str(d.name), at, face: face ?? at, y, b: str(d.building) }];
    });
    all.push({ doors, own: Array.isArray(h.buildings) ? h.buildings.map(str) : [], inset: str(obj(h.inset).building), mark: str(h.landmark) });
  }
  return all;
}

function modelDoors(entries: Map<string, AssetEntry> | undefined, buildings: Pick<Building, 'id' | 'landmark'>[]): ModelDoor[] {
  if (!entries) return [];
  const ids = new Set(buildings.map((b) => b.id)), marks = new Set(buildings.map((b) => b.landmark).filter(Boolean)), own: ModelDoor[] = [], other: ModelDoor[] = [];
  for (const m of modelsOf(entries)) {
    const mine = m.own.some((id) => ids.has(id));
    if (!mine && !ids.has(m.inset) && !marks.has(m.mark)) continue;
    for (const d of m.doors) if (!d.b || ids.has(d.b)) (mine ? own : other).push(d);
  }
  return own.concat(other);
}


export interface Sill { lo: number; hi: number; known: boolean }
interface Said { out?: number; raised: number }
export interface Spot { at: XZ; y?: number; named: boolean }
interface Pairing {
  on: boolean;
  doors: ModelDoor[];
  sills: WeakMap<Entrance, Sill>;
  said: Map<HeroExit, Said>;
  shift: [number, number, number];
  auto: number;
  fixed: Map<HeroExit, Entrance | null>;
  sides: Set<Entrance>;
  dropped: Set<string>;
  id: Map<HeroExit, string>;
  spots: Map<HeroExit, Spot>;
  loose: Set<HeroExit>;
  left: Map<HeroExit, Entrance>;
}

let world: { on: boolean; entries?: Map<string, AssetEntry>; joined: Pick<Building, 'id' | 'landmark'>[] } = { on: true, joined: [] };
export function pairWith(on: boolean, entries?: Map<string, AssetEntry>, joined: Pick<Building, 'id' | 'landmark'>[] = []) { world = { on, entries, joined }; }

const kept = new WeakMap<HeroSpec, Pairing>();

function records(s: Obj): Obj[] {
  const given = list(s.exits).filter((x) => pts(x.at, 2) || pts(x.at, 3));
  return [...given.filter((x) => x.main === true), ...given.filter((x) => x.main !== true)];
}

function spotIn(name: string): { at: XZ; y?: number } | undefined {
  const v = name.replace(/^[[(]|[\])]$/g, '').split(',').map((q) => (q.trim() ? Number(q) : NaN));
  return pts(v, 2) ? { at: [v[0], v[1]] } : pts(v, 3) ? { at: [v[0], v[2]], y: v[1] } : undefined;
}

function resolve(name: string, doors: readonly Entrance[], drawn: ModelDoor[], x: HeroExit | undefined, height: (d: Entrance) => number): { d: Entrance; id: string } | undefined {
  const near = (at: XZ, y: number | undefined, r: number, among = doors) => {
    let best: Entrance | undefined, low = Infinity;
    for (const d of among) {
      const g = gap(d.at, at);
      if (g > r) continue;
      const c = g + (y === undefined ? 0 : Math.abs(height(d) - y));
      if (c < low) { low = c; best = d; }
    }
    return best;
  };
  const idOf = (d: Entrance) => drawn.find((m) => gap(m.at, d.at) < 0.5 || gap(m.face, d.at) < 0.5)?.ids[0] ?? '';
  const spot = spotIn(name);
  if (spot) { const d = near(spot.at, spot.y ?? x?.at.y, SPOT); return d && { d, id: idOf(d) }; }
  const cut = name.indexOf(':'), model = cut > 0 && drawn.some((m) => m.model === name.slice(0, cut)) ? name.slice(0, cut) : '', id = model ? name.slice(cut + 1) : name;
  const carried = doors.find((d) => str(obj((d as { portal?: unknown }).portal).id) === id || str((d as { id?: unknown }).id) === id);
  if (carried) return { d: carried, id };
  for (const m of drawn) if ((!model || m.model === model) && m.ids.includes(id)) {
    const d = near(m.at, m.y, NUDGE) ?? near(m.face, m.y, NUDGE);
    if (d) return { d, id: m.ids[0] };
  }
  const want = fold(name), called = doors.filter((d) => !!want && fold(d.name ?? '') === want);
  for (const m of drawn) if (want && fold(m.name) === want) { const d = near(m.at, m.y, NUDGE); if (d && !called.includes(d)) called.push(d); }
  const d = x ? near(x.at.at, x.at.y, Infinity, called) : called[0];
  return d && { d, id: idOf(d) };
}

function serving(at: XZ, y: number, doors: readonly Entrance[], drawn: ModelDoor[], x: HeroExit, tenant: boolean, height: (d: Entrance) => number): Entrance | undefined {
  const near = (p: XZ, r: number) => doors.filter((d) => gap(d.at, p) <= r).sort((m, n) => gap(m.at, p) + Math.abs(height(m) - y) - gap(n.at, p) - Math.abs(height(n) - y))[0] as Entrance | undefined;
  const m = drawn.find((q) => gap(q.face, at) <= AT / 2), here = (m && near(m.at, NUDGE)) ?? near(at, AT);
  if (here || tenant) return here;
  return x.matched && !x.serves && doors.includes(x.door) && gap(x.door.at, at) <= SERVES ? x.door : near(at, SERVES);
}

export function notePairs(spec: HeroSpec, e: AssetEntry, doors: readonly Entrance[], ground: (x: number, z: number) => number): Map<HeroExit, Entrance | null> {
  const s = obj(e.extra?.interior), raw = records(s), sh = obj(s.portal).shift, oy = spec.origin[1];
  const P: Pairing = {
    on: world.on, doors: world.on ? modelDoors(world.entries, [spec.b, ...world.joined]) : [], sills: new WeakMap(), said: new Map(),
    shift: pts(sh, 3) ? [sh[0], sh[1], sh[2]] : [0, 0, 0], auto: fin(s.lift) ? 0 : Math.max(0, spec.lift), fixed: new Map(), sides: new Set(), dropped: new Set(), id: new Map(), spots: new Map(), loose: new Set(), left: new Map(),
  };
  kept.set(spec, P);
  if (!P.on) return P.fixed;
  spec.exits.forEach((x, i) => {
    const r = raw[i] ?? {}, o = Array.isArray(r.outside) ? { at: r.outside } : obj(r.outside), y = pts(o.at, 3) ? o.at[1] : fin(o.y) ? o.y : undefined, up = obj(r.portal).raised;
    P.said.set(x, { out: y === undefined ? undefined : y + oy + levelOff(spec.origin, x.at.level) - P.shift[1], raised: fin(up) ? Math.max(-3, Math.min(3, up)) : 0 });
  });
  const height = (d: Entrance) => sillOf(spec, d, doorY(d) ?? ground(d.at[0], d.at[1])).hi, taken = new Set<Entrance>();
  for (const [key, c] of Object.entries(obj(asked(spec)))) {
    const name = str(obj(c).pair);
    if (!name) continue;
    const x = spec.exits.find((q) => q.id === key), side = !x && /^side\d*$/.test(key);
    if (!x && !side) { console.warn(`[interiors] ${spec.id}: no exit ${key} to pair with "${name}"`); continue; }
    if (name.toLowerCase() === 'none') { if (x) P.fixed.set(x, null); else P.dropped.add(key); continue; }
    const spot = x && spotIn(name);
    if (x && spot) {
      if (gap([x.at.at[0] - P.shift[0], x.at.at[1] - P.shift[2]], spot.at) > REACH) { console.warn(`[interiors] ${spec.id}: "${name}" lies too far from exit ${key}`); continue; }
      const tenant = s.doors === 'own', d = serving(spot.at, spot.y ?? x.at.y, doors.filter((q) => !taken.has(q)), P.doors, x, tenant, height);
      if (!d && !tenant) { console.warn(`[interiors] ${spec.id}: no outside door "${name}" for exit ${key}`); continue; }
      const m = d && P.doors.find((q) => gap(q.at, d.at) < 0.5 || gap(q.face, d.at) < 0.5);
      if (d) P.fixed.set(x, d); else P.loose.add(x);
      P.id.set(x, m?.ids[0] ?? '');
      P.spots.set(x, { ...spot, named: !!d && gap(d.at, spot.at) <= ON });
      if (d) taken.add(d);
      continue;
    }
    const got = resolve(name, doors, P.doors, x, height);
    if (!got || taken.has(got.d)) { console.warn(`[interiors] ${spec.id}: no outside door "${name}" for exit ${key}`); continue; }
    if (!x) { P.sides.add(got.d); taken.add(got.d); continue; }
    if (gap([x.at.at[0] - P.shift[0], x.at.at[1] - P.shift[2]], got.d.at) > REACH) { console.warn(`[interiors] ${spec.id}: "${name}" lies too far from exit ${key}`); continue; }
    P.fixed.set(x, got.d); P.id.set(x, got.id); taken.add(got.d);
  }
  return P.fixed;
}

const active = (spec: HeroSpec) => { const P = kept.get(spec); return P?.on ? P : undefined; };
export const fixedPairs = (spec: HeroSpec): ReadonlyMap<HeroExit, Entrance | null> => active(spec)?.fixed ?? new Map();
export const fixedSide = (spec: HeroSpec, d: Entrance) => !!active(spec)?.sides.has(d);
export const droppedSide = (spec: HeroSpec, id: string) => !!active(spec)?.dropped.has(id);
export function leftBehind(spec: HeroSpec, x: HeroExit, d: Entrance | undefined) { const P = active(spec); if (P && d && P.fixed.has(x) && P.fixed.get(x) !== d) P.left.set(x, d); }
export const asideOfExit = (x: HeroExit, p: XZ) => { const [fx, fz] = yawForward(x.at.yaw); return (p[1] - x.at.at[1]) * fx - (p[0] - x.at.at[0]) * fz; };
export function doorstepAt(spec: HeroSpec, x: HeroExit, step: XZ, out: number): XZ | undefined {
  const P = active(spec), to = P?.loose.has(x) ? P.spots.get(x)!.at : undefined;
  if (!to || Math.abs(asideOfExit(x, to) - asideOfExit(x, step)) <= 0.5) return undefined;
  const [fx, fz] = yawForward(x.at.yaw);
  return [to[0] + fx * out, to[1] + fz * out];
}

const plants = new WeakMap<Entrance, Entrance | null>();
export const planted = (d: Entrance, was: Entrance | undefined) => { plants.set(d, was ?? null); };
export const replacedBy = (d: Entrance) => plants.get(d);
export const fixedSpot = (spec: HeroSpec | undefined, x: HeroExit | undefined) => (spec && x ? active(spec)?.spots.get(x) : undefined);
export const pairing = (spec: HeroSpec) => !!active(spec);
export const fixedId = (spec: HeroSpec | undefined, x: HeroExit | undefined) => (spec && x ? active(spec)?.id.get(x) : undefined);


export function sillOf(spec: HeroSpec, d: Entrance, y: number): Sill {
  const P = kept.get(spec), had = P?.sills.get(d);
  if (had) return had;
  const one = (v: number): Sill => ({ lo: v, hi: v, known: true });
  let s: Sill;
  const given = doorY(d);
  let m: ModelDoor | undefined, low = Infinity;
  if (given === undefined) for (const q of P?.doors ?? []) {
    const g = Math.min(gap(q.at, d.at), gap(q.face, d.at));
    if (g > SAME || q.y === undefined) continue;
    const c = g + Math.abs(q.y - y) * 0.25;
    if (c < low) { low = c; m = q; }
  }
  if (given !== undefined) s = one(given);
  else if (m) s = one(m.y!);
  else {
    const base = spec.b.baseY, foot = fin(base) && base > y && base - y <= PLINTH ? base : y;
    s = { lo: y, hi: foot + (fin(d.steps) ? Math.max(0, Math.min(MOST_STEPS, d.steps)) * RISER : 0), known: false };
  }
  P?.sills.set(d, s);
  return s;
}

export const riseOver = (y: number, s: Sill) => (y > s.hi ? y - s.hi : y < s.lo ? y - s.lo : 0);

function apart(P: Pairing, y: number, s: Sill) {
  const r = riseOver(y, s);
  return r > 0 ? Math.max(0, r - P.auto) : -r;
}

export function sideLevel(spec: HeroSpec, d: Entrance, y: number, floor: number) {
  const P = active(spec);
  if (!P) return true;
  return P.sides.has(d) || apart(P, floor, sillOf(spec, d, y)) <= SIDE_RISE;
}

function unexplained(spec: HeroSpec, P: Pairing, x: HeroExit, d: Entrance, y: number) {
  const s = sillOf(spec, d, y), said = P.said.get(x), at = x.at.y - P.shift[1];
  let r = apart(P, at, s);
  if (said?.raised) r = Math.min(r, apart(P, at - said.raised, s));
  if (said?.out !== undefined) r = Math.min(r, apart(P, said.out, s));
  return r;
}

export function guessLevel(spec: HeroSpec, x: HeroExit, d: InteriorsEntrance, y: number) {
  const P = active(spec);
  if (P && P.left.get(x) === d) return false;
  return !P || (fin(d.level) && d.level > 0 && d.level === x.at.level) || unexplained(spec, P, x, d, y) <= GUESS_RISE;
}

export function riseCost(spec: HeroSpec, x: HeroExit, d: Entrance, y: number, was: number) {
  const P = active(spec);
  return P ? unexplained(spec, P, x, d, y) * WEIGHT : was;
}
