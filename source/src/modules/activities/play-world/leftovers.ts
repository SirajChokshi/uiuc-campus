import type { Ctx } from '../../../core/types.ts';
import type { SpawnOpts, Vehicle } from '../../vehicles/api.ts';

export interface Leftovers {
  adopt(v: Vehicle, o?: SpawnOpts & { away?: boolean }): boolean;
  holds(v: Vehicle): boolean;
}

const layers = new WeakMap<object, Leftovers>();
export const offerLeftovers = (ctx: object, l: Leftovers) => { layers.set(ctx, l); };

export function keepable(ctx: Ctx, v: Vehicle, o: SpawnOpts = {}) {
  if (o.indoor || o.kinematic || o.enterable === false || o.driver === 'ai' || (o.owner && o.owner !== 'activities') || v.kind === 'bus') return false;
  if (v.driver !== 'none' || v.kinematic || Math.abs(v.speed ?? 0) > 2) return false;
  if (v.object && (!v.object.visible || !v.object.parent)) return false;
  if (ctx.services.vehicles?.share?.is?.(v)) return false;
  return true;
}

export function leaveBehind(ctx: Ctx, v: Vehicle, o?: SpawnOpts & { away?: boolean }) {
  const l = layers.get(ctx);
  if (!l) return false;
  try { return l.adopt(v, o); } catch (e) { console.warn('[world] leftover', e); return false; }
}
export const handedOver = (ctx: Ctx, v: Vehicle) => !!layers.get(ctx)?.holds(v);

export interface Leftovers { makeRoom(p: readonly [number, number]): void }
export function makeRoom(ctx: Ctx, p: readonly [number, number]) { layers.get(ctx)?.makeRoom(p); }

export interface Placed { v?: Vehicle; at?: [number, number]; yaw?: number; y?: number }
export interface Leftovers { place(kind: string, at: readonly [number, number], yaw: number, o: SpawnOpts, exact: boolean): Placed | null }

export function placeAmong(ctx: Ctx, kind: string, at: readonly [number, number], yaw: number, o: SpawnOpts = {}, exact = false) {
  const l = layers.get(ctx);
  if (!l) return null;
  try { return l.place(kind, at, yaw, o, exact); } catch (e) { console.warn('[world] leftover', e); return null; }
}

const light = (k: string) => k === 'bike' || k === 'scooter';
export const roomFor = (k: string) => (light(k) ? 2 : 5);

export function fitsAgain(ctx: Ctx, v: Vehicle, was: SpawnOpts, kind: string, o: SpawnOpts) {
  if (v.kind !== kind || o.indoor || o.kinematic || o.enterable === false || o.driver === 'ai' || (o.owner && o.owner !== 'activities')) return false;
  if ((o.color ?? '') !== (was.color ?? '') || (o.label ?? '') !== (was.label ?? '') || (o.modelId && o.modelId !== (was.modelId ?? v.modelId))) return false;
  if (JSON.stringify(o.room ?? null) !== JSON.stringify(was.room ?? null)) return false;
  const st = ctx.services.vehicles?.status?.(v);
  return v.driver === 'none' && !v.kinematic && !(st && (st.flipped || st.water > 0.2)) && (!st || st.drivable || !!ctx.services.vehicles.repair);
}

export function renew(ctx: Ctx, v: Vehicle, o: SpawnOpts) {
  const V = ctx.services.vehicles;
  ctx.services.traffic?.release(v);
  V.setDamageRules?.(v, null); V.setLocked?.(v, false);
  if (v.health < 100) { if (V.repair) V.repair(v); else v.health = 100; }
  v.siren = false; v.indicator = null; v.giveWay = undefined;
  if (o.label !== undefined) v.label = o.label;
  v.control?.(0, 0, 0);
}

export interface Leftovers { seen(p: [number, number], r: number): boolean }
export function quietSpot(ctx: Ctx, kind: string, at: [number, number], yaw: number): { at: [number, number]; yaw: number } {
  const l = layers.get(ctx), V = ctx.services.vehicles, same = { at, yaw };
  if (!l || !V?.findSpawnSpot || !l.seen(at, 3)) return same;
  if (V.near(at[0], at[1], roomFor(kind)).some((v) => v.kind === kind && l.holds(v))) return same;
  for (const d of [15, 30, 45]) for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2, x = at[0] + Math.cos(a) * d, z = at[1] + Math.sin(a) * d;
    if (l.seen([x, z], 3)) continue;
    const s = V.findSpawnSpot(kind as Vehicle['kind'], x, z, { yaw, radius: 12 });
    if (s && Math.hypot(s.x - at[0], s.z - at[1]) < 60 && !l.seen([s.x, s.z], 3)) return { at: [s.x, s.z], yaw: s.yaw };
  }
  return same;
}
