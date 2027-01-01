
import { yawForward } from '../../../core/geo.ts';
import { pacingOf } from '../../../core/pipelines.ts';
import { motionOf, type Motion } from '../../../core/preload-approach.ts';
import { preloadOf } from '../../../core/preload-ready.ts';
import type { Request } from '../../../core/prepare-ahead.ts';
import type { Ctx } from '../../../core/types.ts';
import { covered } from '../../../core/warmup.ts';
import type { Estate } from '../estate.ts';
import { KEEP, RANGE } from '../seamless/early-pick.ts';
import { FirstBinds, type Wanted } from './first-bind.ts';

export const DRIVE = 600, CLOSING = 0.85;
export const MISS = 100, HOLD = 2;
const ALONG = 0.05, STICK = 20;
export const WALK = 400, PACE = 4;
const ARRIVE = 120, SLOWING = 11;
export const REST = 1000, QUIET = 20000;

export function drivesTo(d: number, closing: number, speed: number) {
  if (d >= DRIVE || speed < 1 || closing <= 0) return false;
  const cos = Math.min(1, closing / speed);
  return cos >= CLOSING || d * Math.sqrt(1 - cos * cos) < MISS;
}

export function missOf(d: number, closing: number, speed: number) {
  const cos = Math.min(1, closing / speed);
  return d * Math.sqrt(Math.max(0, 1 - cos * cos));
}

export function mover(ctx: Ctx): { riding: boolean; speed: number; m: Motion } {
  const P = ctx.services.player, v = P.vehicle, m = motionOf(ctx, P, ctx.time ?? 0);
  return { riding: !!v || P.mode === 'drive' || P.mode === 'ride', speed: v ? Math.abs(v.speed) : Math.hypot(P.velocity?.x ?? 0, P.velocity?.z ?? 0), m };
}
export const awayFrom = (ctx: Ctx, h: Estate) => { const p = ctx.services.player.position; return Math.hypot(h.spec.origin[0] - p.x, h.spec.origin[2] - p.z); };
const closingOn = (m: Motion, h: Estate) => m.closing(h.spec.origin[0], h.spec.origin[2]);

class Rest {
  private at = [NaN, NaN, NaN, NaN, NaN]; private since = 0;
  still(ctx: Ctx, now: number) {
    const e = ctx.camera?.matrixWorld?.elements;
    if (!e) return false;
    const v = [e[12], e[13], e[14], e[8], e[10]];
    if (v.some((x, i) => !(Math.abs(x - this.at[i]) < (i < 3 ? 0.05 : 0.01)))) { this.at = v; this.since = now; }
    return now - this.since >= REST;
  }
}

class Watch {
  homes: readonly Estate[] = [];
  readonly rest = new Rest();
  private ctx: Ctx;
  private seen = new Map<Estate, number>();
  private busy: Estate | null = null; private until = -Infinity;
  private aim: Estate | null = null; private since = 0;

  constructor(ctx: Ctx) { this.ctx = ctx; }

  occupied(now: number): Estate | null {
    for (const h of this.homes) {
      const stage = h.showing ? 3 : h.model ? 2 : h.loading ? 1 : 0, was = this.seen.get(h) ?? 0;
      this.seen.set(h, stage);
      if (h.loading || stage > was) { this.busy = h; this.until = now + QUIET; }
    }
    return now < this.until ? this.busy : null;
  }

  arriving(): Estate | null {
    const { riding, speed } = mover(this.ctx);
    for (const h of this.homes) if (h.wanted || (riding && speed < SLOWING && awayFrom(this.ctx, h) < ARRIVE)) return h;
    return null;
  }

  along(homes: readonly Estate[], vx: number, vz: number, kept: Estate | null = null): Estate | null {
    const p = this.ctx.services.player.position, speed = Math.hypot(vx, vz);
    let best: Estate | null = null, least = Infinity;
    for (const h of homes) {
      const dx = h.spec.origin[0] - p.x, dz = h.spec.origin[2] - p.z, a = Math.hypot(dx, dz), c = a > 1e-3 ? (dx * vx + dz * vz) / a : speed;
      if (!drivesTo(a, c, speed)) continue;
      const k = missOf(a, c, speed) + ALONG * a - (h === kept ? STICK : 0);
      if (k < least) { best = h; least = k; }
    }
    return best;
  }

  target(): Estate | null {
    const { riding, m } = mover(this.ctx), t = this.ctx.time ?? 0;
    const best = riding ? this.along(this.homes, m.vx, m.vz, this.aim) : null;
    if (best !== this.aim || t < this.since) { this.aim = best; this.since = t; }
    return best && t - this.since >= HOLD && m.speed > m.peak - 3 ? best : null;
  }

  nearest(): Estate | null {
    let best: Estate | null = null;
    for (const h of this.homes) if (!best || awayFrom(this.ctx, h) < awayFrom(this.ctx, best)) best = h;
    return best;
  }

  frame(now: number) {
    this.rest.still(this.ctx, now);
    if (this.ctx.services?.player) { this.occupied(now); this.target(); }
  }
}

const watches = new WeakMap<object, Watch>();
const watchOf = (ctx: Ctx) => { let w = watches.get(ctx); if (!w) watches.set(ctx, (w = new Watch(ctx))); return w; };

type Pace = NonNullable<ReturnType<typeof pacingOf>> & { stats?: { pending: number } };
const paceOf = (ctx: Ctx) => (ctx.renderer ? (pacingOf(ctx.renderer) as Pace | undefined) : undefined);

export function knowHomes(ctx: Ctx, homes: readonly Estate[]) {
  const w = watchOf(ctx);
  if (!w.homes.length) paceOf(ctx)?.follow(() => w.frame(performance.now()));
  w.homes = homes;
}

export function arrivingAt(ctx: Ctx): Estate | null {
  const w = watchOf(ctx);
  return w.occupied(performance.now()) ?? w.arriving();
}
export function targetOf(ctx: Ctx): Estate | null {
  const w = watchOf(ctx), h = w.target();
  return h && !w.occupied(performance.now()) ? h : null;
}
export function aheadFor(ctx: Ctx, homes: readonly Estate[]): Estate | null {
  const { riding, m } = mover(ctx), w = watchOf(ctx), yaw = ctx.services.player.vehicle?.yaw;
  if (!riding) return null;
  if (m.speed > 2) return w.along(homes, m.vx, m.vz);
  return yaw === undefined ? null : w.along(homes, ...yawForward(yaw));
}
export function loadingFor(ctx: Ctx): Estate | null {
  if (mover(ctx).riding) return null;
  for (const h of watchOf(ctx).homes) if (h.loading && !h.model && (h.wanted || preloadOf(ctx, h.entry?.id)?.coming)) return h;
  return null;
}

const gates = new WeakMap<Estate, Wanted>();
export function bindAhead(ctx: Ctx, home: Estate): Wanted {
  let gate = gates.get(home);
  if (!gate) gates.set(home, (gate = () => {
    if (!ctx.services.player || home.model) return null;
    const d = awayFrom(ctx, home);
    if (d > RANGE + KEEP) return null;
    const { riding, speed, m } = mover(ctx), seconds = d / Math.max(PACE, speed);
    if (covered()) return { moment: 'hidden', seconds };
    if (ctx.state?.paused) return { moment: 'menu', seconds };
    const w = watchOf(ctx), now = performance.now();
    if (w.occupied(now)) return null;
    const at = w.arriving();
    if (at && at !== home) return null;
    if (w.rest.still(ctx, now) && speed < 0.5) return { moment: 'still', seconds };
    if (!riding) {
      const bound = w.nearest() === home || !!preloadOf(ctx, home.entry?.id)?.coming;
      return bound && d < WALK && closingOn(m, home) > -0.5 ? { moment: 'moving', seconds } : null;
    }
    if (w.target() !== home) return null;
    return { moment: 'driving', seconds: d / Math.max(PACE, closingOn(m, home)) };
  }));
  return gate;
}

export function bindsOf(ctx: Ctx): FirstBinds | null {
  const r = ctx.renderer as unknown as { backend?: object }, pace = paceOf(ctx);
  if (!pace) return null;
  return FirstBinds.for(r.backend, { follow: (f) => pace.follow(f), pending: () => pace.stats?.pending ?? 0 });
}

export const bindHooks = (ctx: Ctx, home: Estate): Pick<Request, 'compile' | 'uses'> => bindsOf(ctx)?.hooks(bindAhead(ctx, home)) ?? {};
