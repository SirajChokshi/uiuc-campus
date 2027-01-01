import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../api.ts';

const LONGEST = 4;
const LET_GO = 0.15;

interface Wait { ctx: Ctx; v: Vehicle; since: number; then: (() => void)[] }
let wait: Wait | null = null;
let ended: { ctx: Ctx; v: Vehicle; at: number; cold: boolean; opened: boolean } | null = null;
const watched = new WeakSet<object>();

const climbing = (ctx: Ctx, v: Vehicle) => { const P = ctx.services.player; return P?.boarding === 'enter' && P.vehicle === v; };

export function watchIgnition(ctx: Ctx) {
  if (!ctx.events || watched.has(ctx.events)) return;
  watched.add(ctx.events);
  ctx.events.on('vehicle:enter', (e) => {
    ended = null;
    if (e?.vehicle && wait?.v === e.vehicle && wait.since === ctx.time) return;
    wait = e?.vehicle && !e.stolen && climbing(ctx, e.vehicle) ? { ctx, v: e.vehicle, since: ctx.time, then: [] } : null;
  });
  ctx.events.on('player:board', (e) => {
    if (!e?.entering || !e.done || !e.vehicle) return;
    const v = e.vehicle, w = wait?.v === v ? wait : null;
    ended = { ctx, v, at: ctx.time, cold: !!w, opened: Math.max(v.doorOpen?.left || 0, v.doorOpen?.right || 0) > 0 };
    if (!w) return;
    wait = null;
    for (const f of w.then) try { f(); } catch (err) { console.warn('[vehicles] ignition', err); }
  });
}

export function awaitingDriver(v: Vehicle | null | undefined) {
  return !!wait && wait.v === v && climbing(wait.ctx, wait.v) && wait.ctx.time - wait.since < LONGEST;
}

export function onceSeated(ctx: Ctx, e: { vehicle: Vehicle; stolen: boolean }, f: () => void) {
  if (!e.vehicle || e.stolen || !climbing(ctx, e.vehicle)) return false;
  watchIgnition(ctx);
  if (wait?.v !== e.vehicle) wait = { ctx, v: e.vehicle, since: ctx.time, then: [] };
  wait.then.push(f);
  return true;
}

export function keepDark(ctx: Ctx, v: { lights?: boolean; braking?: boolean; lightsManual?: boolean }) {
  watchIgnition(ctx);
  if (!awaitingDriver(v as Vehicle)) {
    if (ended?.cold && ended.v === v && ctx.time - ended.at < LET_GO) v.braking = false;
    return;
  }
  if (!v.lightsManual) v.lights = false;
  v.braking = false;
}

export function radioWaits(ctx: Ctx, playing: boolean) {
  watchIgnition(ctx);
  return !playing && awaitingDriver(ctx.services.player?.vehicle);
}

export function calledOff(ctx: Ctx, v: Vehicle | null | undefined) {
  watchIgnition(ctx);
  return ended && ended.ctx === ctx && ended.v === v && ended.at === ctx.time ? ended : null;
}
