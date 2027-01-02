import type { XZ } from '../../../core/data.ts';

export type ArrivalKind = 'marker' | 'host' | 'set';

export const AT_ONCE = 15;
export const PACE: Record<ArrivalKind, { from: number; every: number }> = {
  marker: { from: 0.5, every: 0.25 },
  host: { from: 1, every: 1.5 },
  set: { from: 1.5, every: 1.5 },
};
export const QUIET = 25;
export const SET_REACH = 140;
const FORGET = 1.2;

interface Lane { let: Set<string>; wait: Map<string, { d: number; t: number }>; next: number }
interface Arrival { t: number; on: boolean; lanes: Record<ArrivalKind, Lane>; last: XZ | null }
interface World { services?: { player?: { position: { x: number; z: number }; velocity?: { x: number; z: number } }; activities?: { run?: unknown } }; state?: { waypoint?: XZ | null } }

const arrivals = new WeakMap<object, Arrival>();
const KINDS: ArrivalKind[] = ['marker', 'host', 'set'];
const lane = (k: ArrivalKind): Lane => ({ let: new Set(), wait: new Map(), next: PACE[k].from });

export function beginArrival(ctx: object) {
  arrivals.set(ctx, { t: 0, on: true, lanes: { marker: lane('marker'), host: lane('host'), set: lane('set') }, last: null });
}

export function endArrival(ctx: object) {
  const a = arrivals.get(ctx);
  if (a) a.on = false;
}

export function tendArrival(ctx: object, dt: number) {
  const a = arrivals.get(ctx);
  if (!a?.on) return;
  const p = (ctx as World).services?.player?.position, me: XZ | null = p ? [p.x, p.z] : null;
  const jumped = !!me && !!a.last && a.t > 1 && Math.hypot(me[0] - a.last[0], me[1] - a.last[1]) > 80;
  a.last = me;
  a.t += Math.min(dt, 0.1);
  if (jumped || a.t > QUIET + 15) { a.on = false; return; }
  for (const kind of KINDS) {
    const l = a.lanes[kind];
    if (a.t < l.next || !l.wait.size) continue;
    let best = '', low = Infinity;
    for (const [k, q] of l.wait) {
      if (a.t - q.t > FORGET) l.wait.delete(k);
      else if (q.d < low) { low = q.d; best = k; }
    }
    if (!best) continue;
    l.let.add(best); l.wait.delete(best);
    l.next = a.t + PACE[kind].every;
  }
}

const live = (ctx: object | undefined) => {
  const a = ctx && arrivals.get(ctx);
  return a?.on && !(ctx as World).services?.activities?.run ? a : null;
};

export const arriving = (ctx: object | undefined) => !!live(ctx);

export const hushed = (ctx: object | undefined) => (live(ctx)?.t ?? QUIET) < QUIET;

export function setReach(ctx: object | undefined, reach: number, off?: (w: XZ) => number) {
  if (!ctx || !arrivals.has(ctx)) return reach;
  const { services, state } = ctx as World;
  if (services?.activities?.run) return reach;
  const w = state?.waypoint;
  if (off && w && off(w) < 10) return reach;
  const v = services?.player?.velocity, ahead = v ? Math.hypot(v.x, v.z) * 6 : 0;
  return Math.min(reach, Math.max(SET_REACH, ahead));
}

const near = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const approach = (ctx: object) => { const v = (ctx as World).services?.player?.velocity; return v ? Math.hypot(v.x, v.z) * 3 : 0; };
const chosen = (ctx: object, at?: XZ) => { const w = (ctx as World).state?.waypoint; return !!at && !!w && near(at, w) < 10; };

export function admits(ctx: object | undefined, kind: ArrivalKind, key: string, d: number, at?: XZ) {
  const a = live(ctx);
  if (!a || !ctx) return true;
  const l = a.lanes[kind];
  if (l.let.has(key)) return true;
  if (d <= Math.max(AT_ONCE, approach(ctx)) || chosen(ctx, at)) { l.let.add(key); l.wait.delete(key); return true; }
  l.wait.set(key, { d, t: a.t });
  return false;
}

export function admitsAt(ctx: object | undefined, kind: ArrivalKind, key: string, at: XZ) {
  if (!live(ctx)) return true;
  const p = (ctx as World).services?.player?.position;
  return admits(ctx, kind, key, p ? Math.hypot(p.x - at[0], p.z - at[1]) : 0, at);
}
