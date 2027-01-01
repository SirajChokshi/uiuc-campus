import type { Ctx } from '../../../core/types.ts';

export interface Holder<T> { of: T; rank: number;   gone: number;   own: boolean }

export const NEAR = 24;
export const SHARPEN = 18;
const AHEAD = 1000;
export const HANDOVER = 6;
export const AT_ONCE = 32;

export const WALKED = 4, SETTLE = 10;
const STRIDE = 1.5;

export class OnFoot {
  private since = -1; private x = 0; private z = 0; private ax = 0; private az = 0; private on = false;
  arrive() { this.since = -1; }
  check(ctx: Ctx, now = ctx.time) {
    const p = ctx.services.player;
    if (p?.vehicle) { this.since = -1; return (this.on = false); }
    if (this.on || ctx.config.capture || p?.cameraShotActive) return true;
    if (!p) return false;
    const { x, z } = p.position, step = Math.hypot(x - this.x, z - this.z);
    this.x = x; this.z = z;
    if (this.since < 0 || step > STRIDE) { this.since = now; this.ax = x; this.az = z; return false; }
    return (this.on = Math.hypot(x - this.ax, z - this.az) >= WALKED || now - this.since >= SETTLE);
  }
}

export const rankOf = (d: number, upTo: number) => (d > upTo ? d + AHEAD : d);

export const pressing = (rank: number, own: boolean) => own && rank <= NEAR;

export function givers<T>(all: Holder<T>[], rank: number, own: boolean): Holder<T>[] {
  if (!pressing(rank, own)) return [];
  const order = (h: Holder<T>) => (h.rank === Infinity ? 1e9 + h.gone : (h.own ? 0 : 1e6) + h.rank);
  return all.filter((h) => h.rank === Infinity || (h.own ? h.rank > Math.max(rank + 15, rank * 2) : h.rank > Math.max(6, rank * 0.75)))
    .sort((a, b) => order(b) - order(a));
}

export interface Bar { used: number; x: number; z: number }
export const barAt = (used: number, at: { x: number; z: number }): Bar => ({ used: used - 0.15, x: at.x, z: at.z });
export const barred = (b: Bar | undefined, used: number, rank: number, own: boolean, at: { x: number; z: number }) =>
  !!b && used >= b.used && rank > (own ? NEAR : 6) && Math.hypot(at.x - b.x, at.z - b.z) < 60;
