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
const lasting = new WeakMap<Errand, { lasts: () => Car | null; asked: unknown; paused: boolean; label: () => string }>();

export function leadToCar(ctx: Ctx, car: Car, name: string): boolean {
  const d = desks.get(ctx);
  if (!d) return false;
  const p = ctx.services.player.position, at = spot(car), w = ctx.state.waypoint;
  d.now = dist(at, [p.x, p.z]) > nearest ? { car, at, name, kept: isXZ(w) ? [w[0], w[1]] : null } : null;
  return true;
}

let nearest = FAR;
export function leadToCarFrom(ctx: Ctx, car: Car, name: string, far: number): boolean {
  nearest = far;
  try { return leadToCar(ctx, car, name); } finally { nearest = FAR; }
}

export function dropCar(ctx: object): boolean {
  const d = desks.get(ctx), was = !!d?.now;
  if (d) d.now = null;
  return was;
}

export function keepLeading(ctx: Ctx, lasts: () => Car | null, label: () => string, asked = false): boolean {
  const e = desks.get(ctx)?.now;
  if (e) lasting.set(e, { lasts, label, asked: asked ? ctx.services.activities?.active ?? null : null, paused: false });
  return !!e;
}

export const keptCar = (ctx: object): Errand | null => desks.get(ctx)?.now ?? null;

export const carLabel = (ctx: object) => { const e = desks.get(ctx)?.now; return e ? lasting.get(e)?.label() ?? e.name : ''; };

export const carErrand = (ctx: object): Errand | null => { const e = desks.get(ctx)?.now; return e && !lasting.get(e)?.paused ? e : null; };

const twoWheels = (v: object) => { const k = v as { kind?: string; spec?: { two?: unknown } }; return !!k.spec?.two || k.kind === 'bike' || k.kind === 'scooter'; };

export function errandNow(ctx: Ctx, here: XZ, w: XZ | null): Errand | null {
  const d = desks.get(ctx), e = d?.now;
  if (!d || !e) return null;
  const S = ctx.services, P = S.player;
  const l = lasting.get(e);
  if (l) {
    e.car = l.lasts() ?? e.car;
    const now = spot(e.car), active = S.activities?.active ?? null, ride = P.vehicle as object | null;
    if (ride === e.car || P.dead || e.car.driver === 'player') return (d.now = null);
    if (active !== l.asked) l.asked = null;
    const busy = (!!active && active !== l.asked) || (!!ride && !twoWheels(ride)) || P.mode === 'ride'
      || e.car.driver !== 'none' || e.car.health <= 0 || !(S.vehicles?.all as readonly Car[] | undefined)?.includes(e.car);
    if (!busy && !l.paused && (e.kept ? !w || dist(w, e.kept) >= 1 : !!w)) return (d.now = null);
    e.kept = w ? [w[0], w[1]] : null;
    l.paused = busy;
    if (busy) return null;
    if (dist(now, here) < REACHED) return (d.now = null);
    if (dist(now, e.at) > 3) e.at = now;
    return e;
  }
  const at = spot(e.car);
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

export function stepsAlong(line: readonly XZ[], from: number, every: number, most: number): XZ[] {
  const out: XZ[] = [];
  let next = from;
  for (let i = 1; i < line.length && out.length < most; i++) {
    const a = line[i - 1], b = line[i], l = dist(a, b);
    for (; next <= l && out.length < most; next += every) out.push([a[0] + ((b[0] - a[0]) * next) / l, a[1] + ((b[1] - a[1]) * next) / l]);
    next -= l;
  }
  return out;
}
