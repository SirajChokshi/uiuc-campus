
import { askTrip } from '../../../core/seamless/tripload.ts';
import { tripsOf } from '../../../core/seamless/tripload-net.ts';
import { hurryDecodes } from '../../../core/seamless/tripload-decode.ts';
import { prioritizeDecodes } from '../../../core/slim/decodes.ts';
import type { Ctx } from '../../../core/types.ts';

export const LOAD_S = 14, AHEAD_MOST = 200;
export const OWED_M = 40;

export const nearHomeStats = { drive: 0, driveRefused: 0, passed: 0, owed: 0, refused: 0, overlap: 0, beside: 0, started: 0, mended: 0, freed: 0, last: '' };

export const owedNow = (gap: number, speed: number) => gap <= Math.max(OWED_M, Math.min(AHEAD_MOST, Math.max(speed, 7) * LOAD_S));

export function overlapNow(ctx: Ctx, path: string, extra: string[]) {
  const lib = ctx.assets?.packed, net = lib && tripsOf(lib);
  if (!net || net.of(path) || ctx.config.capture) return;
  askTrip(path, { extra });
  nearHomeStats.overlap++;
}

export const SHORT_S = 6, MEND_MOST = 40;

export interface Watched {
  short: boolean;
  moved: boolean;
}

export class HomeWatch {
  private since = -1; private next = 0; private n = 0; private at = -Infinity;
  get mends() { return this.n; }
  mend(w: Watched, t: number): boolean {
    if (t - this.at > 10) this.since = -1;
    this.at = t;
    if (!w.short) { this.since = -1; this.n = 0; return false; }
    if (this.since < 0) { this.since = t; this.next = t + SHORT_S; return false; }
    if (w.moved) { this.next = Math.max(this.next, t + SHORT_S); return false; }
    if (t < this.next) return false;
    this.n++;
    this.next = t + Math.min(MEND_MOST, SHORT_S * 2 ** this.n);
    nearHomeStats.mended++;
    return true;
  }
}

export function pushDecodes(id: string, level: number, path?: string) {
  const a = prioritizeDecodes(id, level), b = path ? hurryDecodes(path) : () => {};
  return () => { a(); b(); };
}
