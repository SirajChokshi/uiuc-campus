import { clamp, type Move } from '../melee/rules.ts';

export const RUN = 3.2;
export const CHARGE = 5, DASH = 3.8;

export function leadIn(m: Move, gap: number, usual: number, speed: number) {
  if (m.style === 'leap') return clamp(gap / Math.max(speed, 7) - m.impact, 0, 0.4);
  if (m.style === 'rush') return clamp(gap / 7 - m.impact, 0, 0.25);
  return usual;
}

export function lungeSpeed(m: Move, gap: number, t: number, impact: number, dt: number) {
  const left = Math.max(impact - t - 0.02, dt), even = gap / left;
  if (m.style === 'leap' || m.style === 'rush' || impact < 0.16) return Math.min(11, even);
  const T = Math.max(impact - 0.02, dt), at = (x: number) => { const u = clamp(x / T, 0, 1); return u * u * (3 - 2 * u) * 0.6 + u * 0.4; };
  const a = at(t), b = at(t + dt), rest = 1 - a;
  return Math.min(11, rest > 1e-3 ? Math.max(even * 0.5, (gap * (b - a)) / rest / dt) : even);
}
