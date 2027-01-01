import { clamp } from './boxes.ts';

const DEG = Math.PI / 180;
export const FROM = 10;
const LOW = 13.4, MID = 26.8, HIGH = 40.2;

export function curve(j: number, low: number, mid: number, high: number) {
  if (!(j > FROM)) return 0;
  if (j < LOW) return (low * (j - FROM)) / (LOW - FROM);
  if (j < MID) return low + ((mid - low) * (j - LOW)) / (MID - LOW);
  return mid + (high - mid) * Math.min(1.1, (j - MID) / (HIGH - MID));
}

export interface Recoil {
  tip: number;
  dip: number;
  hop: number; cant: number;
  rise: number; fall: number;
  back: number; slow: number;
}

export function recoilFor(j: number): Recoil | null {
  if (!(j > FROM)) return null;
  return {
    tip: curve(j, 2.5, 6.5, 14) * DEG,
    dip: curve(j, 1.6, 4.8, 6) * DEG,
    hop: curve(j, 0, 0.02, 0.1),
    cant: curve(j, 0, 1.2, 3.5) * DEG,
    rise: 0.1 + curve(j, 0.02, 0.08, 0.16),
    fall: 0.22 + curve(j, 0.04, 0.2, 0.32),
    back: curve(j, 2, 3.8, 5.4),
    slow: 7 + curve(j, 0, 1.5, 3),
  };
}

export function arc(t: number, rise: number, fall: number) {
  if (t <= 0) return 0;
  if (t < rise) { const u = 1 - t / rise; return 1 - u * u; }
  const u = (t - rise) / fall;
  if (u < 1) return 1 - u * u * (0.6 + 0.4 * u);
  const r = (t - rise - fall) / 0.28;
  return r < 1 ? 0.14 * 4 * r * (1 - r) : -1;
}

export const ROCK = 0.9;
export function rock(t: number, rise: number, fall: number) {
  const top = rise * 0.8;
  if (t <= 0) return 0;
  if (t < top) { const u = 1 - t / top; return 1 - u * u; }
  const u = t - top;
  return Math.exp((-1.1 * u) / fall) * Math.cos((u / fall) * (Math.PI / 2)) * clamp((fall + ROCK - u) / 0.3, 0, 1);
}

export const kickFor = (j: number) => curve(j, 0.22, 0.6, 1);

export const heaviness = (closing: number, jolt: number) => clamp((closing - 16) / 10.8, 0, 2.4) * clamp((jolt - 4) / 5, 0, 1);

export function wreckRoom(speed: number, heavy = 1) {
  const loose = (speed * speed) / 8.4, held = Math.min(loose, 6 + Math.max(0, speed - 8) * 0.65);
  return loose + (held - loose) * clamp(heavy * 1.4, 0, 1);
}

export const wreckDrag = (speed: number, heavy: number) => (speed < 1 ? 4.2 : clamp(((speed * speed) / (2 * wreckRoom(speed, heavy))) * 1.1, 4.2, 20));

export function kickShape(weight: number, along: number, across: number) {
  const back = along < -0.3, k = Math.min(1, weight);
  return {
    push: clamp(along * k * (back ? 0.5 : 1.2), -1, 1),
    side: clamp(across * 0.4 * k, -0.4, 0.4),
    up: -0.25 * k,
    nod: -0.06 * k * (0.5 + 0.5 * Math.abs(along)) * (back ? -0.6 : 1),
    fov: clamp(-(2 + 6 * k) * k * (back ? -0.5 : 1), -8, 8),
    seconds: 0.4 + 0.6 * k,
    kick: true,
  };
}

export const HEAVY = 3000;

export function heavyRecoil(j: number, mass: number, arm: number): Recoil | null {
  const R = recoilFor(j);
  if (!R) return null;
  const k = clamp(1 - (mass - HEAVY) / 30000, 0.7, 0.95), a = Math.max(1.5, arm);
  return {
    ...R,
    tip: Math.min(R.tip * 0.7 * k, 0.3 / a),
    dip: Math.min(R.dip * k * 0.95, 0.22 / a),
    hop: 0,
    cant: R.cant * 0.4,
    rise: R.rise * 1.25,
    fall: R.fall * 1.2,
    back: R.back * 0.6 * k,
  };
}
