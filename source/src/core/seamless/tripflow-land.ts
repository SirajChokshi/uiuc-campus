
import { HOP } from '../indoors-hop.ts';
import { placing } from '../spawn-guard.ts';
import type { Ctx } from '../types.ts';
import { covered } from '../warmup.ts';

export const NEARBY = 20;
export const KEPT_MS = 15000;
export const AFTER_MS = 1500;

export const landStats = { left: 0, reused: 0, owed: 0 };

export const landRules = { reuse: true };

type Spot = { x: number; z: number };
type Game = Pick<Ctx, 'chunks'> & { config?: { capture?: boolean }; services?: { player?: { position: Spot }; interiors?: { inside?: unknown } } };
interface State {
  keeper: boolean;
  goal: Spot | null;
  leaving: boolean;
  owed: Spot | null;
  last: (Spot & { at: number }) | null;
}
const states = new WeakMap<object, State>();
const stateOf = (ctx: object) => { let s = states.get(ctx); if (!s) states.set(ctx, (s = { keeper: false, goal: null, leaving: false, owed: null, last: null })); return s; };
const far = (a: Spot, x: number, z: number) => Math.hypot(a.x - x, a.z - z) > HOP;

export function keepOwed(ctx: object, on: boolean, to?: readonly [number, number] | null) {
  const s = stateOf(ctx);
  s.keeper = on;
  s.goal = on && to && Number.isFinite(to[0] + to[1]) ? { x: to[0], z: to[1] } : null;
  if (!on) s.owed = null;
}

export async function leaveFor<T>(ctx: Game, to: readonly [number, number] | null | undefined, exit: () => Promise<T>): Promise<T> {
  const p = ctx.services?.player?.position, s = states.get(ctx);
  if (!to || !p || !s?.keeper || !covered() || ctx.config?.capture || ctx.chunks?.opening || !far(p, to[0], to[1])) return exit();
  s.leaving = true; s.last = null;
  try { return await exit(); } finally { s.leaving = false; }
}

export function settleFor(ctx: Game, x: number, z: number, intent: string | undefined, hop: boolean, settle: () => Promise<void>, now = performance.now()): Promise<void> {
  if (ctx.config?.capture || ctx.chunks?.opening) return settle();
  const s = stateOf(ctx);
  if ((s.leaving && intent !== 'indoor') || (intent === 'outdoor' && s.goal && covered() && far(s.goal, x, z))) {
    s.owed = { x, z }; s.last = null; landStats.left++;
    return Promise.resolve();
  }
  s.owed = null; s.goal = null;
  const l = s.last;
  if (l && landRules.reuse && intent !== 'indoor' && !ctx.chunks?.settling && !ctx.services?.interiors?.inside && Math.hypot(x - l.x, z - l.z) <= NEARBY && now - l.at <= (covered() ? KEPT_MS : AFTER_MS)) {
    landStats.reused++;
    return Promise.resolve();
  }
  s.last = null;
  const done = settle();
  if (hop || intent === 'indoor' || !landRules.reuse || !covered()) return done;
  return done.then(() => { s.last = { x, z, at: performance.now() }; });
}

export function owedSettle(ctx: Game): Promise<void> | null {
  const s = states.get(ctx), o = s?.owed;
  if (!s || !o) return null;
  s.owed = null; landStats.owed++;
  const p = ctx.services?.player?.position ?? o;
  return placing(ctx, 'outdoor', p.x, p.z, async () => { await ctx.chunks.settle(p.x, p.z); }).catch(() => {});
}
