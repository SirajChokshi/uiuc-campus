



import { SLOT } from '../state.ts';

export const HEAVY_TEXEL = SLOT.more + 2;
export const CELLS = 14;
export const WEBS = 4;
export const CUTS = [7, 9, 10, 11] as const;
export const channel = (k: number) => (k < 8 ? SLOT.glass * 4 + k : HEAVY_TEXEL * 4 + k - 8);

const q = (x: number, n: number) => Math.round(Math.min(1, Math.max(0, x)) * n);

export const Z_STEP = 0.01, Z_FROM = -12, PITCH_STEP = 0.005, PITCH_FROM = 0.2;
export const codeHead = (inside: boolean, z: number, pitch: number) => 1 + 2 * (inside ? 1 : 0) + 4 * z + 8192 * pitch;

export function codeCell(v: number, open: number) {
  if (v <= 0) return 0;
  if (v < 1) return v < 0.45 ? 1 : v < 0.7 ? 2 : 3;
  return open >= 0.95 ? 7 : 4 + Math.min(2, Math.floor(open * 3.2));
}

export const A_STEP = 0.06, B_STEP = 0.1;
export const cutA = (i: number) => i * A_STEP;
export const cutB = (j: number) => (j <= 20 ? j * B_STEP : 2 + (j - 20) * 0.4);
export const codeCut = (corner: number, i: number, j: number) => corner + 4 * i + 128 * j;
export const cutOf = (c: number) => ({ corner: c & 3, a: cutA((c >> 2) & 31), b: cutB(c >> 7) });

export const codeShape = (cut: number, cell: number, flanks: number) => cut + 4096 * cell + 65536 * flanks;

export const codeScreenHead = (parts: number, bar: number, rear: number, cut: number) =>
  (parts === 4 ? 2 : parts === 2 ? 1 : 0) + 4 * q(bar, 63) + 256 * rear + 2048 * (cut >> 1);

export const codeWeb = (level: number, x: number, y: number) => (level > 0 ? Math.max(1, q(level, 15)) : 0) + 16 * q(x * 0.5 + 0.5, 15) + 256 * q(y * 0.5 + 0.5, 7);
