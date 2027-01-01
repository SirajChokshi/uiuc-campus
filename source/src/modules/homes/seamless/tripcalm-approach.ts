
import type { Ctx } from '../../../core/types.ts';
import { askTrip } from '../../../core/seamless/tripload.ts';
import { tripsOf } from '../../../core/seamless/tripload-net.ts';

export const COVER_MS = 2500;
export const COPIES_MS = 1500;
export const DOOR_M = 8;
export const OVERLAP_M = 40;
export const QUIET = 40;
export const CLEARING = 200;
const POLL = 30;

export const mayOverlap = (gap: number, backlog: number, before = backlog) =>
  gap < OVERLAP_M && (backlog <= QUIET || (backlog <= CLEARING && backlog <= before * 0.75));

export function overlapLoad(ctx: Ctx, path: string, extra: string[]) {
  const lib = ctx.assets?.packed, net = lib && tripsOf(lib);
  if (!net || net.of(path) || ctx.chunks?.opening || ctx.config.capture) return;
  askTrip(path, { extra });
}

export interface Covered {
  sharp(): boolean;
  needed(): boolean;
  tick(dt: number, waited: number): void;
}

export async function coverUntilSharp(c: Covered, now = () => performance.now()) {
  const t0 = now();
  let last = t0;
  while (!c.sharp() && !c.needed() && now() - t0 < COVER_MS) {
    await new Promise((r) => setTimeout(r, POLL));
    const t = now();
    c.tick((t - last) / 1000, t - t0);
    last = t;
  }
}
