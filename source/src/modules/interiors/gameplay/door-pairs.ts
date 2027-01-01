
import type { Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { aimedOf, noteAimed, routeOf } from '../door-routes.ts';
import { stepOf } from '../hero-site.ts';
import { exitFor, gap, type HeroExit, type HeroSpec } from '../hero-spec.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const is3 = (v: unknown): v is number[] => Array.isArray(v) && v.length === 3 && v.every(fin);

const IN = 0.3;
const APART = 0.8;
const TAKEN = 1.5;

export interface DoorRow {
  offsets: number[];
  half: number;
  between: boolean;
}

const offsetsOf = (p: Obj) => (Array.isArray(p.offsets) ? p.offsets : []).filter((n): n is number => fin(n) && Math.abs(n) < 20);

export function beside(at: XZ, yaw: number, o: number): XZ {
  const [fx, fz] = yawForward(yaw);
  return [at[0] + fz * o, at[1] - fx * o];
}

export function rowOf(offsets: readonly number[], width: number, lean = 0): DoorRow | null {
  const kept: number[] = [];
  for (const o of [...offsets].sort((a, b) => Math.abs(a) - Math.abs(b) || Math.abs(a - lean) - Math.abs(b - lean) || a - b)) if (!kept.some((q) => Math.abs(q - o) < APART)) kept.push(o);
  if (!kept.length) return null;
  if (kept.length > 1 && Math.abs(Math.abs(kept[0]) - Math.abs(kept[1])) < 0.05 && Math.abs(kept[1] - lean) < Math.abs(kept[0] - lean)) [kept[0], kept[1]] = [kept[1], kept[0]];
  const sorted = [...kept].sort((a, b) => a - b), pitch = Math.min(Infinity, ...sorted.slice(1).map((s, i) => s - sorted[i]));
  const half = Math.min(width, pitch, 4) / 2;
  return { offsets: kept, half, between: Math.abs(kept[0]) > Math.min(IN, half) };
}

function modelRow(model: { origin: readonly number[]; doors?: readonly { at: readonly number[]; yaw?: number }[] } | undefined, e: Entrance): DoorRow | null {
  if (!model?.doors || !Array.isArray(model.origin)) return null;
  const [ox, oy, oz] = model.origin, [fx, fz] = yawForward(e.yaw), y = (e as { doorY?: number }).doorY;
  for (const d of model.doors) {
    if (!Array.isArray(d.at)) continue;
    const three = d.at.length >= 3, mid: XZ = [ox + d.at[0], oz + d.at[three ? 2 : 1]];
    if (gap(mid, e.at) >= 0.3 || (three && fin(y) && Math.abs(oy + d.at[1] - y) > 1)) continue;
    const p = obj((d as { portal?: unknown }).portal), o = offsetsOf(p);
    if (!o.length) return null;
    const at: XZ = is3(p.at) && gap([p.at[0], p.at[2]], mid) < 2 ? [p.at[0], p.at[2]] : mid, yaw = fin(p.yaw) ? p.yaw : e.yaw;
    return rowOf(o.map((s) => { const q = beside(at, yaw, s); return (q[0] - e.at[0]) * fz - (q[1] - e.at[1]) * fx; }), fin(p.width) && p.width > 0 ? p.width : 1.4);
  }
  return null;
}

export function portalOfExit(interior: unknown, spec: Pick<HeroSpec, 'exits'>, x: HeroExit): Obj {
  const raw = obj(interior).exits;
  const given = (Array.isArray(raw) ? raw.map(obj) : []).filter((q) => Array.isArray(q.at) && (q.at.length === 2 || q.at.length === 3) && q.at.every(fin));
  return obj([...given.filter((q) => q.main === true), ...given.filter((q) => q.main !== true)][spec.exits.indexOf(x)]?.portal);
}

export function exitRow(interior: unknown, spec: HeroSpec, x: HeroExit, e: Pick<Entrance, 'at' | 'yaw'>): DoorRow | null {
  const p = portalOfExit(interior, spec, x), o = offsetsOf(p);
  if (!o.length) return null;
  const [fx, fz] = yawForward(e.yaw), [gx, gz] = yawForward(x.at.yaw);
  if (fx * gx + fz * gz < 0.7) return null;
  const at: XZ = is3(p.at) && gap([p.at[0], p.at[2]], x.at.at) < 2 ? [p.at[0], p.at[2]] : x.at.at;
  if (gap(at, e.at) > 3) return null;
  const side = (q: XZ) => (q[0] - e.at[0]) * fz - (q[1] - e.at[1]) * fx;
  const free = o.map((s) => beside(at, x.at.yaw, s)).filter((q) => !spec.exits.some((k) => k !== x && Math.abs(k.at.y - x.at.y) < 2.5 && gap(k.at.at, q) < TAKEN));
  return rowOf(free.map(side), fin(p.width) && p.width > 0.5 ? p.width : 1.8, side(x.inside.at));
}

export function doorRow(model: Parameters<typeof modelRow>[0], e: Entrance, hero?: { spec: HeroSpec; interior: unknown } | null, others: readonly Entrance[] = []): DoorRow | null {
  if (!fin(e.yaw)) return null;
  let row: DoorRow | null = null;
  if (hero) {
    const r = routeOf(hero.spec, e), x = r ? r.exit : exitFor(hero.spec, e);
    if (x && (!r || r.to === 'exit')) row = exitRow(hero.interior, hero.spec, x, e);
  }
  row ??= modelRow(model, e);
  if (!row) return null;
  const offsets = row.offsets.filter((o, i) => i === 0 || !others.some((q) => q !== e && q?.at && gap(q.at, e.at) >= 0.3 && gap(q.at, beside(e.at, e.yaw, o)) < TAKEN));
  return { ...row, offsets };
}

export const aimOf = (row: DoorRow | null) => (row?.between ? row.offsets[0] : 0);

export function aimedDoor<E extends Entrance & { step?: XZ }>(e: E, row: DoorRow | null): E {
  const o = aimOf(row);
  if (!o) return e;
  const had = aimedOf(e);
  if (had) return had as E;
  const at = beside(e.at, e.yaw, o), step = e.step ?? stepOf(e);
  const out: E = { ...e, at, ...(step && { step: [step[0] + at[0] - e.at[0], step[1] + at[1] - e.at[1]] as XZ }) };
  noteAimed(e, out);
  return out;
}

export function rowLanding<T extends { at: XZ; y?: number }>(step: T, e: Entrance, row: DoorRow | null, y: number, free: (x: number, y: number, z: number) => number | undefined): T {
  if (!row?.between) return step;
  const [fx, fz] = yawForward(e.yaw), now = (step.at[0] - e.at[0]) * fz - (step.at[1] - e.at[1]) * fx;
  if (row.offsets.some((o) => Math.abs(o - now) <= IN)) return step;
  const y0 = step.y ?? y;
  for (const o of row.offsets.slice(0, 2)) {
    const at = beside(step.at, e.yaw, o - now), g = free(at[0], y0, at[1]);
    if (g !== undefined && Math.abs(g - y0) < 0.4) return { ...step, at, ...(step.y !== undefined && { y: g }) };
  }
  return step;
}
