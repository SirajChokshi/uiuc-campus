
import type { AssetEntry } from '../../core/assets.ts';
import type { Building, Entrance, XZ } from '../../core/data.ts';
import type { HeroExit, HeroSpec } from './hero-spec.ts';
import { doorY, outside } from './threshold.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pts = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length === n && v.every(fin);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export type DoorName = XZ | [number, number, number] | string;
export interface NamedDoor { id: string; at: XZ; y?: number }

const NEAR = 3;
export const MOST = 10;
const NUDGE = 3;

export const portalId = (v: unknown) => str(obj(obj(v).portal).id);

export function namedDoors(models: Iterable<AssetEntry> | undefined, buildings: Pick<Building, 'id' | 'landmark'>[]): NamedDoor[] {
  const out: NamedDoor[] = [], ids = new Set(buildings.map((b) => b.id)), marks = new Set(buildings.map((b) => b.landmark).filter(Boolean)), later: NamedDoor[] = [];
  for (const e of models ?? []) {
    const h = obj(e?.extra?.hero), o = h.origin, inset = obj(h.inset);
    if (!pts(o, 3) || !Array.isArray(h.doors)) continue;
    const own = Array.isArray(h.buildings) && h.buildings.some((id) => ids.has(id));
    if (!own && !ids.has(str(inset.building)) && !marks.has(str(h.landmark))) continue;
    const into = own ? out : later;
    for (const d of list(h.doors)) {
      const id = portalId(d) || str(d.id);
      if (!id || (str(d.building) && !ids.has(str(d.building)))) continue;
      const p = obj(d.portal).at;
      if (pts(d.at, 3)) into.push({ id, at: [o[0] + d.at[0], o[2] + d.at[2]], y: o[1] + d.at[1] });
      else if (pts(d.at, 2)) into.push({ id, at: [o[0] + d.at[0], o[2] + d.at[1]] });
      else if (pts(p, 3)) into.push({ id, at: [p[0], p[2]], y: p[1] });
    }
  }
  return later.length ? [...out, ...later] : out;
}
export const mentionsIds = (s: Obj) => [...(Array.isArray(s.closedDoors) ? s.closedDoors : []), ...list(s.exits).flatMap((x) => [portalId(x), ...(Array.isArray(x.alsoDoors) ? x.alsoDoors : [])])].some((v) => !!str(v));

export function doorNames<D extends Entrance>(s: Obj, raw: Obj[], spec: HeroSpec, named: NamedDoor[], height: (d: D) => number) {
  const [ox, oy, oz] = spec.origin;
  const find = (at: XZ, y: number | undefined, r: number, doors: readonly D[]) => {
    let best: D | undefined, bd = Infinity;
    for (const d of doors) {
      const g = gap(d.at, at);
      if (g > r) continue;
      const c = g + (y === undefined ? 0 : Math.abs(height(d) - y));
      if (c < bd) { bd = c; best = d; }
    }
    return best;
  };
  const byId = (id: string, doors: readonly D[]) => {
    if (!id) return undefined;
    const carried = doors.find((d) => portalId(d) === id);
    if (carried) return carried;
    const n = named.find((q) => q.id === id);
    return n && find(n.at, n.y, NUDGE, doors);
  };
  const one = (v: unknown, doors: readonly D[]): D | undefined => {
    if (typeof v === 'string') return byId(v.trim(), doors);
    if (pts(v, 2)) return find([v[0] + ox, v[1] + oz], undefined, NEAR, doors);
    return pts(v, 3) ? find([v[0] + ox, v[2] + oz], v[1] + oy, NEAR, doors) : undefined;
  };
  const all = (v: unknown, doors: readonly D[]) => (Array.isArray(v) ? v : []).flatMap((q) => one(q, doors) ?? []);
  const s3 = obj(s.portal).shift, [sx, sz] = pts(s3, 3) ? [s3[0], s3[2]] : [0, 0];
  const within = (i: number, d: D | undefined) => {
    const x = spec.exits[i];
    if (!d || !x) return d;
    const p = obj(raw[i]?.portal), reach = MOST + Math.max(0, ...(Array.isArray(p.offsets) ? p.offsets.filter(fin).map(Math.abs) : []));
    const at: XZ = [x.at.at[0] - sx, x.at.at[1] - sz];
    return gap(at, d.at) <= reach ? d : undefined;
  };
  const paired = (i: number, doors: readonly D[]) => within(i, byId(portalId(raw[i]), doors));
  const listed = (i: number) => (Array.isArray(raw[i]?.alsoDoors) ? (raw[i].alsoDoors as unknown[]) : []);
  const also = (i: number, doors: readonly D[]) => all(listed(i), doors).filter((d) => within(i, d));
  return {
    paired,
    also,
    refused: (doors: readonly D[]) => raw.flatMap((x, i) => [byId(portalId(x), doors), ...all(listed(i), doors)].flatMap((d) => (d && !within(i, d) ? [{ exit: spec.exits[i], door: d, off: gap([spec.exits[i].at.at[0] - sx, spec.exits[i].at.at[1] - sz], d.at) }] : []))),
    claimed: (doors: readonly D[]) => new Set(raw.flatMap((_, i) => [paired(i, doors), ...also(i, doors)].flatMap((d) => d ?? []))),
    shut: (doors: readonly D[]) => all(s.closedDoors, doors),
  };
}

export type RouteKind = 'exit' | 'generated' | 'closed';
export interface Route {
  door: Entrance;
  b: string;
  to: RouteKind;
  exit?: HeroExit;
  why: string;
  off: number;
}
export interface Routing { routes: Route[];   front: Route; refused?: { exit: HeroExit; door: Entrance; off: number }[] }
const routed = new WeakMap<HeroSpec, Routing>();
export const routingOf = (spec: HeroSpec) => routed.get(spec);
export const setRouting = (spec: HeroSpec, r: Routing) => { routed.set(spec, r); };
const aimed = new WeakMap<Entrance, Entrance>(), recorded = new WeakMap<Entrance, Entrance>();
export function noteAimed(e: Entrance, copy: Entrance) { aimed.set(e, copy); recorded.set(copy, e); }
export const aimedOf = (e: Entrance) => aimed.get(e);
export const recordedOf = (e: Entrance) => recorded.get(e) ?? e;

export function routeOf(spec: HeroSpec, d: Entrance | undefined): Route | undefined {
  const r = d && routed.get(spec);
  if (!r || !d) return undefined;
  d = recordedOf(d);
  for (const q of r.routes) if (q.door === d) return q;
  for (const q of r.routes) if (Math.abs(q.door.at[0] - d.at[0]) < 0.5 && gap(q.door.at, d.at) < 0.5 && Math.abs((doorY(q.door) ?? 1e5) - (doorY(d) ?? 1e5)) < 0.5) return q;
  return undefined;
}
export const turnsAway = (spec: HeroSpec, d: Entrance | undefined) => { const q = routeOf(spec, d); return !!q && q.to !== 'exit'; };

export function yieldToNeighbours(all: Iterable<Routing>, ground: (x: number, z: number) => number) {
  const list = [...new Set(all)], height = (d: Entrance) => doorY(d) ?? ground(d.at[0], d.at[1]);
  const ways = list.flatMap((R) => R.routes.filter((r) => r.to === 'exit').map((r) => ({ R, r, step: outside(r.door, (x, z, y) => y).at })));
  for (const R of list) for (const r of R.routes) {
    if (r.to !== 'generated' || r.door.main) continue;
    if (ways.some((w) => w.R !== R && w.r.b !== r.b && gap(w.step, r.door.at) < gap(w.step, w.r.door.at) && Math.abs(height(w.r.door) - height(r.door)) < 2.5)) { r.to = 'closed'; r.why = 'crowded'; }
  }
}
