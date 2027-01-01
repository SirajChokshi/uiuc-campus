import { clamp } from './track.ts';

export const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
const five = (v: number) => Math.max(5, Math.round(v / 5) * 5);

export function prize(top: number, place: number, field: number) {
  if (place <= 1 || field <= 1) return top;
  const k = clamp((place - 1) / (field - 1), 0, 1);
  const share = 0.15 + 0.85 * (1 - k) ** 1.4;
  return Math.min(Math.max(5, top - 5 * (place - 1)), five(top * share));
}

export const awardFor = (place: number, field: number) => (place < field ? (['gold', 'silver', 'bronze'] as const)[place - 1] ?? null : null);

export interface Entry { s: number;   at: number }

export function order<T extends Entry>(list: readonly T[]): T[] {
  return [...list].sort((a, b) => (a.at !== b.at ? a.at - b.at : b.s - a.s));
}

export interface Pace {
  band: number;
  scale: number;
}

export function pacing(lead: number, slot: number, done: number, p: Pace) {
  const fade = clamp((1 - done) / 0.3, 0, 1);
  const d = lead - slot * fade, dz = 15 * p.scale;
  const e = Math.sign(d) * Math.max(0, Math.abs(d) - dz) / (110 * p.scale);
  const k = (0.4 + 0.6 * fade) * p.band;
  return e > 0 ? 1 - Math.min(1, e) * 0.22 * k : 1 + Math.min(1, -e) * 0.12 * k;
}

export function styleForm(style: 'steady' | 'hothead' | 'closer' | 'drifter', u: number, phase: number) {
  switch (style) {
    case 'steady': return 1 + Math.sin(phase) * 0.01;
    case 'hothead': return 1.06 - 0.12 * u;
    case 'closer': return 0.94 + 0.12 * u;
    case 'drifter': return 1 + Math.sin(phase * 1.6) * 0.05;
    default: { const never: never = style; return never; }
  }
}

export function slots(n: number, scale: number) {
  if (n === 1) return [0];
  return Array.from({ length: n }, (_, i) => (22 - (i / (n - 1)) * 50) * scale);
}

export const MEDALS = ['Bronze', 'Silver', 'Gold'] as const;
export const medal = (score: number, marks: readonly number[]) => marks.filter((m) => score >= m).length;
export function medalPrize(top: number, m: number) { return m <= 0 ? 0 : m >= 3 ? top : five(top * [0, 0.5, 0.72][m]); }

const TUNED: Record<string, number> = { bike: 14, road: 15.5, mountain: 14, cruiser: 14, fixie: 14.5, ebike: 14.8, cargo: 14 };
export function sprintEdge(kind: string, sprint?: number) {
  const was = TUNED[kind];
  return was && sprint ? 1 + clamp(sprint / was - 1, 0, 0.3) * 0.8 : 1;
}
