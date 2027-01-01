
import { pacingOf } from '../../../core/pipelines.ts';
import { firstFrame, framesBegun, tripBegins, withBeside, type Beside } from '../../../core/seamless/tripflow-frame.ts';
import { keepOwed, owedSettle } from '../../../core/seamless/tripflow-land.ts';
import { fillsStreet, hurryStreet, SHADE_MS, STREET_MS, streetFilled } from '../../../core/seamless/tripflow-street.ts';
import type { Ctx } from '../../../core/types.ts';
import type { TripKind } from '../travelui/trip.ts';

export const INTO = 0.15, OUT = 0.25;
export const SOFT_INTO = 0.3, SOFT_OUT = 0.4;
const STRIDE = 0.1;
export const MOVED = 60;

const soft = (k: TripKind) => k === 'recover' || k === 'arrest';

export const isTrip = (kind: TripKind, described: boolean) => kind !== 'rest' && (described || soft(kind));

export function tripFade(kind: TripKind, into: boolean, sec: number) {
  return Math.min(sec, soft(kind) ? (into ? SOFT_INTO : SOFT_OUT) : into ? INTO : OUT);
}

export class FadeClock {
  private last = -1;
  private now: () => number;
  constructor(now = () => performance.now()) { this.now = now; }
  start() { this.last = this.now(); }
  step(dt: number) {
    const t = this.now(), real = this.last < 0 ? 0 : (t - this.last) / 1000;
    this.last = t;
    return Math.max(dt, Math.min(STRIDE, real));
  }
}

export class TripFlow {
  private ctx: Ctx;
  private since = -1;
  private done = false;
  private calm = () => {};
  readonly trip: boolean;
  private street: Beside = {
    ms: STREET_MS + 2 * SHADE_MS,
    run: (redraw, live) => {
      const pipes = (this.ctx.renderer && pacingOf(this.ctx.renderer)) as { stats?: { pending: number } } | undefined;
      return streetFilled(this.ctx, redraw, () => (pipes?.stats?.pending ?? 0) > 0, () => live() && !this.done);
    },
  };

  constructor(ctx: Ctx, trip: boolean, to?: readonly [number, number]) {
    this.ctx = ctx; this.trip = trip;
    if (trip) tripBegins();
    keepOwed(ctx, true, trip ? to : null);
  }

  loads<T>(metres: number, p: Promise<T>): Promise<T> {
    if (!this.trip) return p;
    if (metres > MOVED) p.then(() => { this.since = framesBegun(); if (this.outdoors()) { this.calm(); this.calm = hurryStreet(this.ctx); } }, () => {});
    return p;
  }

  ready(cancelled: boolean): Promise<void> | null {
    if (this.done) return null;
    const owed = owedSettle(this.ctx);
    const going = () => !cancelled && !this.done && !this.ctx.services?.homes?.current && !this.ctx.services?.interiors?.inside;
    if (owed) return owed.then(() => withBeside(firstFrame(framesBegun()), going) ?? undefined);
    if (cancelled || !this.trip) return null;
    const wait = firstFrame(this.since, undefined, undefined, this.since >= 0 && this.outdoors() ? this.street : undefined);
    return this.since >= 0 ? withBeside(wait, going) : wait;
  }

  private outdoors() { const S = this.ctx.services; return !this.done && fillsStreet(this.ctx) && !S?.homes?.current && !S?.interiors?.inside; }

  over() { if (this.done) return; this.done = true; this.calm(); keepOwed(this.ctx, false); }
}
