import { metric } from '../../../controls/units.ts';
import type { Advice, Desk, Feel, PlanCtx, Venue, VenueAsk } from '../api.ts';

export function order<T extends { id: string }>(c: PlanCtx, kind: string, all: readonly T[]): T[] {
  const asked = all.find((v) => v.id === c.variant);
  const rest = all.filter((v) => v !== asked).map((v) => ({ v, k: c.rng() + (c.before.some((b) => b.kind === kind && b.variant === v.id) ? 2 : 0) })).sort((a, b) => a.k - b.k).map((q) => q.v);
  return asked ? [asked, ...rest] : rest;
}

export function find(c: PlanCtx, ask: VenueAsk, loose: boolean): Venue | null {
  return c.venue({ ...ask, fallback: false }) ?? (loose ? c.venue(ask) ?? c.venue({ ...ask, accept: undefined }) ?? c.venue({ ...ask, accept: undefined, near: (ask.near ?? c.near) * 0.6, far: (ask.far ?? c.far) * 1.5 }) : null);
}

export function firstFit<T extends { id: string }, R>(c: PlanCtx, kind: string, all: readonly T[], lay: (v: T, loose: boolean) => R | null): R | null {
  const list = order(c, kind, all), asked = list[0].id === c.variant;
  if (asked) { const r = lay(list[0], false) ?? lay(list[0], true); if (r) return r; }
  for (const v of list.slice(0, c.rough ? 1 : 3)) { const r = lay(v, false); if (r) return r; }
  return lay(list[0], true);
}

export const paced = (d: Desk, cruise: number, gentle: boolean): Advice | null => (d.driving ? { cruise, gentle } : null);

export const sway = (f: Feel) => (f.turn || f.brake || f.rough ? f.turn / 8 : f.strain);
export const bumps = (f: Feel) => (f.turn || f.brake || f.rough ? Math.max(f.rough / 5, f.brake / 7.5) : f.strain);

export const speedText = (v: number) => (metric() ? `${Math.round(v * 3.6)} km/h` : `${Math.round(v * 2.237)} mph`);
