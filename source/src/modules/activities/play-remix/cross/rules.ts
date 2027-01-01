import { variantAllowed } from '../../peaceful-friendly/variants.ts';
import { grade } from '../../packs/veo/rules.ts';
import { ceiling } from './temper.ts';
import { ERRANDS, KINDS, type Errand, type Kind } from './errands.ts';

export const clamp = (v: number, lo = 0, hi = 1) => (v < lo ? lo : v > hi ? hi : v);
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export const PACE = 0.95;
export const CROWD_COST = 3, EDGE = 0.04;
export const BRUSH = 7.5, THREAD = 6.5;

export const errandAt = (n: number): Errand => { const i = ((Math.floor(n) % ERRANDS.length) + ERRANDS.length) % ERRANDS.length, e = ERRANDS[i]; return isKind(e.kind) ? e : ERRANDS.find((q) => isKind(q.kind)) ?? e; };
export const isKind = (k: unknown): k is Kind => KINDS.includes(k as Kind) && variantAllowed('veo-cross', k as Kind);

export function parFor(kind: Kind, par: number, crowds = 0, forked = false) {
  const base = par * PACE * (forked && crowds ? 1 + EDGE : 1) + crowds * CROWD_COST;
  return Math.round(base * (kind === 'scatter' ? 1.03 : 1) + 2);
}

export const creditFor = (extra: number, share = 0.8) => Math.round((extra / 8) * share + 2);

export const knock = (force: number) => (force < 4 ? 0 : clamp(0.05 + (force - 4) * 0.02, 0, 0.12));
export const BRUSH_COST = 0.04, FALL_COST = 0.12;

export const MELT = 1 / 0.7;

export const thaw = (left: number, dt: number, span: number) => clamp(left - dt / span);

export function rivalPace(lead: number, hard: number) {
  return mix(1.1, 1.18, hard) * mix(1.1, 0.88, clamp((lead + 8) / 16));
}

export interface Outcome { kind: Kind; t: number; par: number;   rough?: number;   kept: number; won?: boolean; extra?: boolean }

export const judge = (o: Outcome): number => Math.min(judged(o), ceiling(o.rough ?? 0));
function judged(o: Outcome): number {
  const time = grade(o.t, o.par), kept = clamp(o.kept);
  switch (o.kind) {
    case 'fragile': return clamp(time - Math.max(0, 0.9 - kept) * 0.7, 0.1);
    case 'melt': return clamp(time - Math.max(0, 0.3 - kept) * 1.5, 0.1);
    case 'rival': return o.won ? clamp(o.t <= o.par * 1.15 ? Math.max(0.82, time) : time) : clamp(Math.min(0.7, time - 0.2), 0.2);
    case 'detour': return clamp(o.extra ? time + 0.08 : time, 0.1);
    case 'relay': return clamp(time, 0.1);
    case 'scatter': return clamp(0.1 + 0.45 * clamp(kept / 0.8) + 0.45 * clamp((time - 0.4) / 0.5), 0.1);
    default: { const never: never = o.kind; return never; }
  }
}

export function chosen(dFast: number, dOther: number, past: number) {
  if (past < 15) return -1;
  if (dFast < 12 && dOther > dFast + 10) return 0;
  if (dOther < 12 && dFast > dOther + 10) return 1;
  return -1;
}
