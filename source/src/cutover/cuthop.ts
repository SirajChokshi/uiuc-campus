
import { onBound } from '../core/seamless/cuthop-ahead.ts';
import type { Ctx } from '../core/types.ts';
import type { Any, Engine } from './api.ts';
import { landing } from './build-bounds.ts';
import { links } from './play-links.ts';

export const FAR = 150;
const SAME = 60, AGAIN = 15000;
const KINDS = new Set(['travel', 'mission', 'arrest', 'bus']);

export class CutHop {
  readonly stats = { trips: 0, last: '' };
  private ctx: Ctx;
  private hop: Any;
  private was = { x: NaN, z: NaN, t: -Infinity };
  private now: () => number;

  constructor(ctx: Ctx, e: Engine, now = () => performance.now()) {
    this.ctx = ctx; this.now = now;
    this.hop = (e.app as Any).cuthop;
    const S: Any = ctx.services;
    const before = links.expectArrival;
    links.expectArrival = (find) => { before?.(find); const { at } = find(); this.expect(at[0], at[1], 'travel'); };
    onBound((x, z) => this.expect(x, z, 'bound'));
    const hud = S.hud, trip = hud?.trip;
    if (typeof trip === 'function') hud.trip = (t: Any) => {
      if (t?.to && KINDS.has(t.kind)) this.expect(t.to[0], t.to[1], t.kind);
      return trip.call(hud, t);
    };
  }

  static of(ctx: Ctx, e: Engine | null) { return (e?.app as Any)?.cuthop ? new CutHop(ctx, e!) : null; }

  expect(x: number, z: number, why: string) {
    const from = this.ctx.services.player?.position;
    if (!from || !Number.isFinite(x) || !Number.isFinite(z)) return false;
    const back = landing(x, z);
    if (back) [x, z] = back;
    if (Math.hypot(x - from.x, z - from.z) < FAR) return false;
    const t = this.now(), w = this.was;
    if (t - w.t < AGAIN && Math.hypot(x - w.x, z - w.z) < SAME) return false;
    this.was = { x, z, t };
    this.stats.trips++; this.stats.last = why;
    this.hop.expect(x, z);
    return true;
  }

  engine() { return this.hop.stats?.() ?? null; }
}
