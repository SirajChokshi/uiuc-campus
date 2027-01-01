
import type { Polygon, XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { edgeDist, inPoly, nearestEdge, polyArea } from '../geom.ts';
import type { HeroHop, HeroRoom, HeroSpec } from '../hero-spec.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : fin(v) ? String(v) : '');
const is2 = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && fin(v[0]) && fin(v[1]);
const ring = (v: unknown): XZ[] | null => {
  const r = Array.isArray(v) && !is2(v[0]) ? v[0] : v;
  return Array.isArray(r) && r.length >= 3 && r.every(is2) ? r : null;
};
const STAIR_ROOM = /stair/i;

export const BEYOND = 1;
const WITHIN = 0.7;
const SLACK = 1.5;

export interface StairCore {
  id: string;
  levels: number[];
  outline: Polygon;
  replaces: string[];
  rooms: HeroRoom[];
  lo: number; hi: number;
}
export interface CoreDoor {
  core: StairCore; hop: HeroHop;
  at: XZ; n: XZ; yaw: number;
  width: number;
  stand: XZ; inside: XZ;
}

const cores = new WeakMap<object, StairCore[]>(), doors = new WeakMap<object, CoreDoor>(), notes = new WeakMap<object, string[]>();
export const coresOf = (spec: object): readonly StairCore[] => cores.get(spec) ?? [];
export const coreDoor = (k: HeroHop | null | undefined): CoreDoor | undefined => (k ? doors.get(k) : undefined);
export const coreNotes = (spec: object): readonly string[] => notes.get(spec) ?? [];
const middle = (p: Polygon): XZ => [p[0].reduce((s, q) => s + q[0], 0) / p[0].length, p[0].reduce((s, q) => s + q[1], 0) / p[0].length];
const off = (p: Polygon, [x, z]: XZ) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));

export const stairNumber = (s: string | undefined) => /stair(?:well|case)?[\s_-]*(\d+)(?!\d)/i.exec(s ?? '')?.[1] ?? '';

export function readCores(spec: HeroSpec, raw: unknown, origin: readonly number[]) {
  if (raw === undefined || raw === null) return;
  const told: string[] = [], out: StairCore[] = [];
  if (!Array.isArray(raw)) told.push('stairCores must be a list');
  for (const [i, v] of (Array.isArray(raw) ? raw : []).entries()) {
    const c = obj(v), id = str(c.id) || `core${i}`, outline = ring(c.outline ?? c.polygon);
    if (out.some((q) => q.id === id)) { told.push(`stair core ${id} is named twice`); continue; }
    if (!outline) { told.push(`stair core ${id} needs an outline`); continue; }
    const poly: Polygon = [outline.map(([x, z]): XZ => [x + origin[0], z + origin[2]])];
    if (polyArea(poly) < 2) { told.push(`stair core ${id} is smaller than 2 m²`); continue; }
    const inside = (r: HeroRoom) => STAIR_ROOM.test(`${r.room.kind} ${r.room.name ?? ''}`) && inPoly(poly, ...r.spot.at);
    const asked = Array.isArray(c.levels) ? c.levels.filter(fin) : [];
    for (const n of asked) if (!spec.levels.some((l) => l.level === n)) told.push(`stair core ${id}: level ${n} is not authored`);
    const levels = spec.levels.filter((l) => (asked.length ? asked.includes(l.level) : l.rooms.some(inside)));
    if (levels.length < 2) { told.push(`stair core ${id} needs at least two authored levels`); continue; }
    const rooms = levels.flatMap((l) => l.rooms.filter(inside)), top = levels.at(-1)!;
    for (const l of levels) if (!l.rooms.some((r) => inside(r) || off(r.room.polygon, poly[0][0]) < 0.5 && inPoly(r.room.polygon, ...middle(poly)))) told.push(`stair core ${id} has no stairwell room on level ${l.level}`);
    out.push({
      id, levels: levels.map((l) => l.level), outline: poly, rooms,
      replaces: (Array.isArray(c.replaces) ? c.replaces : []).map(str).filter(Boolean),
      lo: Math.min(levels[0].y, ...rooms.map((r) => r.y)), hi: Math.max(top.y + top.h, ...rooms.map((r) => r.y + r.h)),
    });
  }
  if (out.length) cores.set(spec, out);
  if (told.length) {
    notes.set(spec, told);
    for (const t of told) console.warn(`[interiors] ${spec.id}: ${t}`);
  }
}

export function coreAt(spec: HeroSpec, k: Obj, hop: HeroHop, fromLevel: number): StairCore | undefined {
  const list = coresOf(spec);
  if (!list.length || hop.kind !== 'door' || hop.to.level !== fromLevel) return undefined;
  const serves = list.filter((c) => c.levels.includes(hop.at.level)), id = str(k.core);
  if (id) {
    const c = serves.find((q) => q.id === id);
    if (!c) console.warn(`[interiors] ${spec.id}: ${hop.id} names stair core ${id}, which does not serve level ${hop.at.level}`);
    return c;
  }
  const c = serves.find((q) => edgeDist(q.outline, ...hop.at.at) < 0.8);
  if (!c) return undefined;
  const [fx, fz] = yawForward(hop.at.yaw);
  return inPoly(c.outline, hop.at.at[0] - fx * 0.6, hop.at.at[1] - fz * 0.6) ? c : undefined;
}

export function noteDoor(core: StairCore, k: Obj, hop: HeroHop): CoreDoor {
  const e = nearestEdge(core.outline, ...hop.at.at), len = e.len || 1;
  let n: XZ = [-(e.b[1] - e.a[1]) / len, (e.b[0] - e.a[0]) / len];
  const t = Math.min(1, Math.max(0, e.t)), edge: XZ = [e.a[0] + (e.b[0] - e.a[0]) * t, e.a[1] + (e.b[1] - e.a[1]) * t];
  if (inPoly(core.outline, edge[0] + n[0] * 0.2, edge[1] + n[1] * 0.2)) n = [-n[0], -n[1]];
  const given = yawForward(hop.at.yaw), lean = given[0] * n[0] + given[1] * n[1];
  if (Number.isFinite(k.yaw) && lean > 0.7) n = given;
  const at = Math.hypot(edge[0] - hop.at.at[0], edge[1] - hop.at.at[1]) > SLACK ? hop.at.at : edge;
  const yaw = yawFromDir(n[0], n[1]);
  const d: CoreDoor = {
    core, hop, at, n, yaw, width: fin(k.width) ? Math.min(3, Math.max(0.9, k.width)) : 1.2,
    stand: [at[0] + n[0] * BEYOND, at[1] + n[1] * BEYOND], inside: [at[0] - n[0] * WITHIN, at[1] - n[1] * WITHIN],
  };
  hop.at = { ...hop.at, at: d.inside, yaw };
  hop.to = { ...hop.to, at: d.stand, y: hop.at.y, yaw };
  hop.exact = true;
  doors.set(hop, d);
  return d;
}

export function noteCapDoor(id: string, level: number, hop: HeroHop, at: XZ, n: XZ): CoreDoor {
  const yaw = yawFromDir(n[0], n[1]), y = hop.at.y, outline: Polygon = [[[at[0] - 0.5, at[1] - 0.5], [at[0] + 0.5, at[1] - 0.5], [at[0] + 0.5, at[1] + 0.5], [at[0] - 0.5, at[1] + 0.5]]];
  const d: CoreDoor = {
    core: { id, levels: [level], outline, replaces: [], rooms: [], lo: y, hi: y + 2.1 }, hop, at, n, yaw, width: 0.9,
    stand: [at[0] + n[0] * BEYOND, at[1] + n[1] * BEYOND], inside: [at[0] - n[0] * WITHIN, at[1] - n[1] * WITHIN],
  };
  hop.at = { ...hop.at, at: d.inside, yaw };
  hop.to = { ...hop.to, at: d.at, y, yaw };
  doors.set(hop, d);
  return d;
}

export const inCore = (spec: object, at: XZ) => coresOf(spec).some((c) => off(c.outline, at) < 0.5);

export function coreStairs(spec: HeroSpec) {
  for (const c of coresOf(spec)) for (const k of spec.stairs) {
    if (k.well || !c.levels.includes(k.at.level) || !c.levels.includes(k.to.level)) continue;
    if (off(c.outline, k.at.at) < 0.5 && off(c.outline, k.to.at) < 0.5) k.well = c.outline;
  }
}

export const backInto = (d: CoreDoor) => ({ ...d.hop.at, at: d.inside, yaw: wrapAngle(d.yaw + Math.PI) });

const shut = new WeakSet<object>();
export const doorShut = (k: HeroHop) => shut.has(k);
export const shutDoor = (k: HeroHop, on = true) => { if (on) shut.add(k); else shut.delete(k); };

export function coreNear(spec: object, level: number, at: XZ): number[] {
  const c = coresOf(spec).find((q) => q.levels.includes(level) && off(q.outline, at) < 0.5), i = c ? c.levels.indexOf(level) : -1;
  return c ? [c.levels[i - 1], c.levels[i + 1]].filter((n) => n !== undefined) : [];
}

export function coreSees(spec: HeroSpec) {
  for (const c of coresOf(spec)) for (let i = 0; i + 1 < c.levels.length; i++) {
    const a = spec.levels.find((l) => l.level === c.levels[i]), b = spec.levels.find((l) => l.level === c.levels[i + 1]);
    if (!a || !b) continue;
    if (a.sees && !a.sees.includes(b.level)) a.sees.push(b.level);
    if (b.sees && !b.sees.includes(a.level)) b.sees.push(a.level);
  }
}
