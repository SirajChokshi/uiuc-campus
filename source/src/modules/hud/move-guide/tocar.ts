import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { dist, isXZ } from '../util.ts';

const FAR = 15;
const REACHED = 8;

interface Car { readonly position: { x: number; y: number; z: number }; readonly driver: string; readonly health: number }
export interface Errand { car: Car; at: XZ; name: string;   kept: XZ | null }

interface Desk { now: Errand | null }
const desks = new WeakMap<object, Desk>();

export function leadToCars(ctx: object) { desks.set(ctx, { now: null }); }

const spot = (c: Car): XZ => [c.position.x, c.position.z];

export function leadToCar(ctx: Ctx, car: Car, name: string, far = FAR): boolean {
  const d = desks.get(ctx);
  if (!d) return false;
  const p = ctx.services.player.position, at = spot(car), w = ctx.state.waypoint;
  d.now = dist(at, [p.x, p.z]) > far ? { car, at, name, kept: isXZ(w) ? [w[0], w[1]] : null } : null;
  return true;
}

export function dropCar(ctx: object): boolean {
  const d = desks.get(ctx), was = !!d?.now;
  if (d) d.now = null;
  return was;
}

export const carErrand = (ctx: object): Errand | null => desks.get(ctx)?.now ?? null;

export function errandNow(ctx: Ctx, here: XZ, w: XZ | null): Errand | null {
  const d = desks.get(ctx), e = d?.now;
  if (!d || !e) return null;
  const S = ctx.services, P = S.player, at = spot(e.car);
  const changed = e.kept ? !w || dist(w, e.kept) >= 1 : !!w;
  if (changed || P.vehicle || P.dead || S.activities?.active || e.car.driver !== 'none' || e.car.health <= 0
    || !(S.vehicles?.all as readonly Car[] | undefined)?.includes(e.car) || dist(at, here) < REACHED) return (d.now = null);
  if (dist(at, e.at) > 3) e.at = at;
  return e;
}

export function pointerAt(x: number, y: number, behind: boolean, side: number) {
  const X = 0.86, TOP = 0.62, LOW = -0.4;
  if (!behind && Math.abs(x) <= X && y <= TOP && y >= LOW) return { x, y, edge: false, angle: 0 };
  let dx = x, dy = y;
  if (behind) { dx = side >= 0 ? 1 : -1; dy = -0.15; }
  const k = Math.min(X / (Math.abs(dx) || 1e-6), (dy > 0 ? TOP : -LOW) / (Math.abs(dy) || 1e-6));
  return { x: dx * k, y: dy * k, edge: true, angle: (Math.atan2(dx, dy) * 180) / Math.PI };
}
