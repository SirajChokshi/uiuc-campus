
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Doorway } from './walkin-api.ts';
import { LEVEL, steps, type Step } from './walkin-dh.ts';
import { flights, stairs, type Flight } from './walkin-dh-view-hook.ts';
import { surveyDoor } from './walkin-survey-doors.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const attempt = <T>(f: () => T): T | null => { try { return f() ?? null; } catch { return null; } };

export interface Spot { x: number; z: number; nx: number; nz: number }
export interface Row {
  id: string; kind: Step['kind']; name?: string; outY: number; inY: number; width: number; source: string; at: [number, number];
  risers?: { t: number; y: number }[]; flight?: { outY: number; inY: number; width: number };
  raised?: unknown; shift?: unknown; main?: boolean;
  why?: string;
}
export interface Feeds { steps: Map<string, Step>; flights: Map<string, Flight>; stairs: { plan: ((s: Step) => Flight | null) | null } }

export const feeds: Feeds = { steps, flights, stairs };
const bare: Feeds = { steps: new Map(), flights: new Map(), stairs: { plan: null } };

export function nearest<T extends Spot & { id: string; kind?: string }>(list: Iterable<T>, kind: string, id: string, spots: readonly Spot[]): T | null {
  let best: T | null = null, low = 1.5;
  for (const q of list) {
    if (q.id === id) return q;
    if (q.kind && q.kind !== kind) continue;
    if (kind === 'authored' && q.id?.includes(':') && q.id.split(':')[0] === id.split(':')[0]) continue;
    for (const p of spots) {
      if (q.nx * p.nx + q.nz * p.nz < 0.7) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d < low) { low = d; best = q; }
    }
  }
  return best;
}

export function withSteps(F: Feeds, row: Row, spots: readonly Spot[], door?: unknown): Row {
  const s = nearest(F.steps.values(), row.kind, row.id, spots), o = obj(door), way = obj(o.way);
  if (s && fin(s.outY) && fin(s.inY)) { row.outY = s.outY; row.inY = s.inY; row.source = 'steps'; }
  if (Math.abs(row.inY - row.outY) <= LEVEL) return row;
  const p = spots[0], ask: Step = { ...(s ?? { id: row.id, kind: row.kind, x: p.x, z: p.z, nx: p.nx, nz: p.nz, width: row.width, outRun: 3, inRun: 3 }), outY: row.outY, inY: row.inY };
  const joins = (f: unknown): f is Flight => { const q = f as Flight | null; return !!q?.risers?.length && (row.kind === 'authored' || Math.abs(q.inY - row.outY) > LEVEL); };
  const own = [o.flight, way.flight, obj(way.floor).flight, way.floor, o.dh, o.steps].find(joins);
  const f = own ?? nearest([...F.flights.values()].filter(joins), row.kind, ask.id, s ? [s, ...spots] : spots) ?? [attempt(() => F.stairs.plan?.(ask))].find(joins);
  if (!f) return row;
  if (row.kind === 'authored' && row.source !== 'steps') { row.outY = f.outY; row.inY = f.inY; }
  row.risers = f.risers.map((q) => ({ t: q.t, y: q.y })); row.flight = { outY: f.outY, inY: f.inY, width: f.width };
  return row;
}

export function floorBefore(ctx: Ctx, x: number, z: number, nx: number, nz: number, near: number): number {
  const ground = (a: number, b: number) => { const g = ctx.services.world?.groundY(a, b); return fin(g) ? g : ctx.geo.height(a, b); };
  for (const t of [0.4, 0.7, 1.0]) {
    const px = x + nx * t, pz = z + nz * t, g = ground(px, pz);
    const hit = ctx.physics?.raycast({ x: px, y: Math.max(near, g) + 1, z: pz }, { x: 0, y: -1, z: 0 }, 4, 3);
    if (hit && hit.normal.y > 0.7) return Math.max(hit.point.y, g);
  }
  return ground(x + nx * 0.5, z + nz * 0.5);
}

export function authoredRow(ctx: Ctx, d: Doorway, F: Feeds = bare, id = `${d.spec.id}:${d.exit.id}`): Row {
  const { spec, exit: x } = d, raw = obj(ctx.assets?.get?.(spec.id)?.extra?.interior);
  const recs = (Array.isArray(raw.exits) ? raw.exits : []).map(obj).filter((q) => Array.isArray(q.at));
  const order = [...recs.filter((q) => q.main === true), ...recs.filter((q) => q.main !== true)];
  const rec = order.find((q) => q.id !== undefined && String(q.id) === x.id) ?? order[spec.exits.indexOf(x)] ?? {};
  const s = surveyDoor(ctx, spec, x, x.serves ?? x.door ?? d.door), shift = obj(rec.portal).shift ?? obj(raw.portal).shift ?? raw.shift;
  const [nx, nz] = yawForward(s.outside.yaw), [ox, oz] = s.outside.at;
  const guessed = !!s.outside.guessed;
  const row: Row = {
    id, kind: 'authored', name: x.door?.name || spec.layout?.name,
    outY: guessed ? floorBefore(ctx, ox, oz, nx, nz, s.inside.y) : s.outside.y, inY: s.inside.y,
    width: Math.min(s.inside.width ?? d.width, s.outside.width ?? d.width), source: guessed ? 'collision' : s.source, at: [ox, oz], main: !!x.main,
  };
  const raised = obj(rec.portal).raised ?? rec.raised;
  if (raised) row.raised = raised;
  if (Array.isArray(shift) ? shift.some((v) => v) : shift) row.shift = shift;
  return withSteps(F, row, [{ x: ox, z: oz, nx, nz }, { x: d.at.x, z: d.at.z, nx: d.nx, nz: d.nz }], d);
}
