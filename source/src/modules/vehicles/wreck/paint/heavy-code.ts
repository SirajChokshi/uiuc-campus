


import { clamp } from './code.ts';

export const BUILD = {
  fibre: 0,
  box: 1,
  alloy: 2,
  steel: 3,
} as const;
export type Build = (typeof BUILD)[keyof typeof BUILD];

export const HEAVY_BIT = 256;
export const BAND = [0.6, 1.65] as const, WIDE = [0.3, 1.7] as const, RISE = [-0.4, 1.1] as const, SPLIT = [0.1, 0.45] as const;

const q = (v: number, [lo, hi]: readonly [number, number], n: number) => Math.round(clamp((v - lo) / (hi - lo), 0, 1) * n);
const unq = (k: number, [lo, hi]: readonly [number, number], n: number) => lo + ((hi - lo) * k) / n;

export interface HeavyHead { fade: number; keep: number; build: number; cab: number; body: number; split: number }
export const packHeavyHead = (h: HeavyHead) => Math.max(1, q(h.fade, [0, 1], 15)) + 16 * (h.keep & 15) + HEAVY_BIT + 512 * (h.build & 3) + 2048 * q(h.cab, BAND, 15) + 32768 * q(h.body, BAND, 15) + 524288 * q(h.split, SPLIT, 7);
export const readHeavyHead = (v: number): HeavyHead => ({ fade: (v & 15) / 15, keep: (v >> 4) & 15, build: (v >> 9) & 3, cab: unq((v >> 11) & 15, BAND, 15), body: unq((v >> 15) & 15, BAND, 15), split: unq((v >> 19) & 7, SPLIT, 7) });

export interface HeavyHit { stuff: number; colour: number; spread: number; tall: boolean; lift: number }
export const packHeavyHit = (h: HeavyHit) => (h.stuff & 3) + 4 * (h.colour & 4095) + 16384 * q(h.spread, WIDE, 7) + (h.tall ? 131072 : 0) + 262144 * q(h.lift, RISE, 15);
export const readHeavyHit = (v: number): HeavyHit => ({ stuff: v & 3, colour: (v >> 2) & 4095, spread: unq((v >> 14) & 7, WIDE, 7), tall: !!(v & 131072), lift: unq((v >> 18) & 15, RISE, 15) });

export interface HeavyRub { from: number; to: number; way: number; strength: number; stuff: number; colour: number; tall: boolean }
export function packHeavyRub(r: HeavyRub | null, hl: number) {
  if (!r || r.strength <= 0.02 || r.to - r.from < 0.05) return 0;
  const R = [-hl, hl] as const;
  return q(r.from, R, 127) + 128 * q(r.to, R, 127) + (r.way < 0 ? 16384 : 0) + 32768 * Math.max(1, q(r.strength, [0, 1], 7)) + 262144 * (r.stuff & 3) + (r.tall ? 1048576 : 0);
}
export function readHeavyRub(v: number, hl: number): HeavyRub | null {
  const k = (v >> 15) & 7, R = [-hl, hl] as const;
  return k ? { from: unq(v & 127, R, 127), to: unq((v >> 7) & 127, R, 127), way: v & 16384 ? -1 : 1, strength: k / 7, stuff: (v >> 18) & 3, colour: 0, tall: !!(v & 1048576) } : null;
}
