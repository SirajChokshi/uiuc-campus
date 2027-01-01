



export const STUFF = { concrete: 0, paint: 1, metal: 2, soft: 3 } as const;
export type Stuff = (typeof STUFF)[keyof typeof STUFF];

export const FACE = { front: 0, rear: 1, left: 2, right: 3 } as const;

export const clamp = (v: number, a: number, b: number) => (v > a ? (v < b ? v : b) : a);
const q = (v: number, lo: number, hi: number, n: number) => Math.round(clamp((v - lo) / (hi - lo), 0, 1) * n);
const unq = (k: number, lo: number, hi: number, n: number) => lo + ((hi - lo) * k) / n;

export const BUMPER = [0.4, 0.85] as const, RIDE = [0.45, 0.9] as const, SPREAD = [0.25, 1.3] as const, LIFT = [-0.2, 0.5] as const, SCRAPE_LIFT = [-0.12, 0.24] as const;

const toSrgb = (c: number) => { c = clamp(c, 0, 1); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; };
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const rgb12 = (r: number, g: number, b: number) => q(toSrgb(r), 0, 1, 15) + 16 * q(toSrgb(g), 0, 1, 15) + 256 * q(toSrgb(b), 0, 1, 15);
export const rgb11 = (c: number) => (c & 255) + 256 * Math.round(((c >> 8) & 15) / 15 * 7);
export const unrgb = (c: number): [number, number, number] => [toLinear((c & 15) / 15), toLinear(((c >> 4) & 15) / 15), toLinear(((c >> 8) & 15) / 15)];

export interface Head { fade: number; keep: number; heavy: boolean; bumper: number; ride: number }
export const packHead = (h: Head) => Math.max(1, q(h.fade, 0, 1, 15)) + 16 * (h.keep & 15) + (h.heavy ? 512 : 0) + 1024 * q(h.bumper, ...BUMPER, 15) + 16384 * q(h.ride, ...RIDE, 15);
export const readHead = (v: number): Head => ({ fade: (v & 15) / 15, keep: (v >> 4) & 15, heavy: !!(v & 512), bumper: unq((v >> 10) & 15, ...BUMPER, 15), ride: unq((v >> 14) & 15, ...RIDE, 15) });

export interface Hit { stuff: number; colour: number; spread: number; lift: number }
export const packHit = (h: Hit) => (h.stuff & 3) + 4 * (h.colour & 4095) + 16384 * q(h.spread, ...SPREAD, 7) + 131072 * q(h.lift, ...LIFT, 7);
export const readHit = (v: number): Hit => ({ stuff: v & 3, colour: (v >> 2) & 4095, spread: unq((v >> 14) & 7, ...SPREAD, 7), lift: unq((v >> 17) & 7, ...LIFT, 7) });

export interface Rub { from: number; to: number; way: number; strength: number; stuff: number; colour: number; lift: number }
export function packRub(r: Rub | null, hl: number) {
  if (!r || r.strength <= 0.02 || r.to - r.from < 0.05) return 0;
  return q(r.from, -hl, hl, 63) + 64 * q(r.to, -hl, hl, 63) + (r.way < 0 ? 4096 : 0) + 8192 * Math.max(1, q(r.strength, 0, 1, 15)) + 131072 * (r.stuff & 3) + 524288 * q(r.lift, ...SCRAPE_LIFT, 3);
}
export function readRub(v: number, hl: number, colours = 0, side = 0): Rub | null {
  const k = (v >> 13) & 15;
  if (!k) return null;
  const c = side ? v11(colours >> 11) : v11(colours & 2047);
  return { from: unq(v & 63, -hl, hl, 63), to: unq((v >> 6) & 63, -hl, hl, 63), way: v & 4096 ? -1 : 1, strength: k / 15, stuff: (v >> 17) & 3, colour: c, lift: unq((v >> 19) & 3, ...SCRAPE_LIFT, 3) };
}
const v11 = (c: number) => (c & 255) + 256 * Math.round((((c >> 8) & 7) / 7) * 15);
export const packRubColours = (a: Rub | null, b: Rub | null) => (a ? rgb11(a.colour) : 0) + 2048 * (b ? rgb11(b.colour) : 0);
