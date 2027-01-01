import type { XZ } from '../../../core/data.ts';
import { allows } from '../../../core/peaceful.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';

const LENDERS = new Set(['own', 'garage', 'player', 'rental', 'veo', 'activities']);
const SERVICE = new Set(['police', 'transit', 'responders', 'cabby']);
const NEAR = 80;
const AGAIN = 3;
const tried = new WeakMap<object, number>(), found = new WeakMap<object, { v: Vehicle | null; t: number }>();

const ownCar = (ctx: Ctx, v: Vehicle) => {
  const own = (ctx.services.vehicles as { own?: { car?: Vehicle | null; is?(v: Vehicle): boolean } } | undefined)?.own;
  return v.owner === 'own' || (!!own && (own.car === v || !!own.is?.(v)));
};

function usable(ctx: Ctx, v: Vehicle | null | undefined): v is Vehicle {
  const vs = ctx.services.vehicles;
  if (!v || !vs?.all.includes(v) || (v as { enterable?: boolean }).enterable === false) return false;
  const st = vs.status?.(v);
  if (st && (!st.drivable || st.locked || st.flipped)) return false;
  if (ownCar(ctx, v)) return true;
  if (SERVICE.has(v.owner) || (v.driver === 'ai' && !(v.owner === 'activities' && v.unoccupied))) return false;
  return LENDERS.has(v.owner) || (v as { leftAt?: number }).leftAt === Infinity || (v.owner === 'vehicles' && !(v as { waiting?: boolean }).waiting && !!vs.share?.is(v));
}

export function lawfulLoan(ctx: Ctx, key: object | null | undefined, had: readonly Vehicle[], kind: VehicleKind, fits: (k: VehicleKind) => boolean,
  lend: (at: XZ, yaw: number) => Vehicle | null | undefined): Vehicle | undefined {
  if (allows('theft') || !key || !ctx.services.vehicles) return had[0];
  const kept = had.find((v) => usable(ctx, v));
  if (kept) return kept;
  const f = found.get(key);
  if (f && ctx.time >= f.t && ctx.time - f.t < 0.5 && (!f.v || usable(ctx, f.v))) return f.v ?? undefined;
  const vs = ctx.services.vehicles, p = ctx.services.player;
  let best: Vehicle | null = null, low = NEAR;
  for (const v of vs.near(p.position.x, p.position.z, NEAR) ?? []) {
    if (v.driver === 'player' || !fits(v.kind) || !usable(ctx, v)) continue;
    const d = Math.hypot(v.position.x - p.position.x, v.position.y - p.position.y, v.position.z - p.position.z);
    if (d < low) { low = d; best = v; }
  }
  const last = tried.get(key);
  if (!best && p.mode === 'foot' && !ctx.services.interiors?.inside && (last === undefined || ctx.time < last || ctx.time - last >= AGAIN)) {
    tried.set(key, ctx.time);
    const s = vs.findSpawnSpot?.(kind, p.position.x, p.position.z, { radius: 50, yaw: p.yaw })
      ?? vs.findSpawnSpot?.(kind, p.position.x, p.position.z, { radius: 50, yaw: p.yaw, where: 'any' });
    const v = s ? lend([s.x, s.z], s.yaw) : null;
    if (usable(ctx, v)) best = v;
  }
  found.set(key, { v: best, t: ctx.time });
  return best ?? undefined;
}
