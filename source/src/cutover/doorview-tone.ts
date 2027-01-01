

export const SEEN = { day: -0.9, dull: -0.6, night: -0.25, near: 0.45, from: 3.5, to: 0.3, most: 0.8 };
export const TRIM = { day: -0.1, night: -0.35 };
export const CROSS = 1.5;

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const liveLevel = (day: number) => 0.12 + 0.2 * day;
export const liveLit = (amb: number, day: number) => Math.max(0.08, Math.min(2, amb) * 0.9 + liveLevel(day) * 0.5);

export function offsetAt(sunY: number, deck: number, depth: number, k: number) {
  const off = lerp(SEEN.night, lerp(SEEN.day, SEEN.dull, clamp01(deck)), smooth(-0.1, 0.25, sunY));
  const n = SEEN.near * smooth(SEEN.from, SEEN.to, depth);
  return off * (1 - (n + (1 - n) * clamp01(k)));
}
export function shownAt(sunY: number, deck: number, depth: number, k: number) {
  return offsetAt(sunY, deck, depth, k) + lerp(TRIM.night, TRIM.day, smooth(-0.1, 0.25, sunY)) * (1 - clamp01(k));
}
export const weightAt = (k: number) => 1 - smooth(0.35, 1, k);

export function seenAt(live: number, want: number, weight: number) {
  return live * (1 - Math.min(SEEN.most, Math.max(0, 1 - want / Math.max(live, 1e-4))) * weight);
}

export function isLive(c: ArrayLike<number>) {
  const k = c[0];
  return k > 0.08 && k < 0.33 && Math.abs(c[1] / k - 0.93) < 0.01 && Math.abs(c[2] / k - 0.85) < 0.01;
}

export class Crossing {
  t = 0;
  jump(inside: boolean) { this.t = inside ? 1 : 0; }
  step(inside: boolean, dt: number) { this.t = clamp01(this.t + ((inside ? 1 : -1) * Math.max(0, dt)) / CROSS); }
  get k() { return this.t * this.t * (3 - 2 * this.t); }
}
