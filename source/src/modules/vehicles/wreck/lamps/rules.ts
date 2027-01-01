import type { Blow } from '../api.ts';

export const CRACKS = 0.2, FAILS = 0.4, DEAD = 0.7;

const cents = (a: number) => Math.floor(a * 100 + 1e-3);
export const stageOf = (a: number) => { const c = cents(a); return c >= DEAD * 100 ? 3 : c >= FAILS * 100 ? 2 : c >= CRACKS * 100 ? 1 : 0; };

const clamp01 = (x: number) => (x > 0 ? Math.min(1, x) : 0);
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const hash = (n: number) => { const q = Math.sin(n * 12.9898 + 4.1414) * 43758.5453; return q - Math.floor(q); };

const HALF = 0.14, SET = 0.45;

type Hit = Pick<Blow, 'x' | 'y' | 'z' | 'nx' | 'nz' | 'spread' | 'amount'>;

export function gapTo(b: Hit, x: number, z: number) {
  const n = Math.hypot(b.nx, b.nz) || 1, nx = b.nx / n, nz = b.nz / n, dx = x - b.x, dz = z - b.z;
  const across = Math.max(0, Math.abs(dx * nz - dz * nx) - Math.max(0, b.spread) - HALF);
  const deep = Math.max(0, Math.abs(dx * nx + dz * nz) - SET);
  return Math.hypot(across, deep * 1.3);
}

export function harm(b: Hit, x: number, y: number, z: number, give = 1) {
  if (!(b.amount > 0.08)) return 0;
  const reach = 0.3 + 0.75 * b.amount;
  const near = 1 - smooth(0, reach, gapTo(b, x, z));
  const over = 1 - 0.8 * smooth(0.9, 1.5, y - Math.max(b.y, 0.6));
  return clamp01(b.amount * 1.05 * near * over * give);
}

export const worsen = (was: number, add: number) => (add < 0.04 ? was : Math.min(1, Math.max(was, add) + Math.min(was, add) * 0.4));

export const wornHarm = (zone: number) => (zone < 0.15 ? 0 : clamp01((zone - 0.05) * 1.25));

export function output(a: number, t: number, seed: number) {
  const s = stageOf(a);
  if (s < 2) return 1;
  if (s > 2) return 0;
  const k = clamp01((a - FAILS) / (DEAD - FAILS)), level = 0.62 - 0.25 * k;
  const spell = Math.floor(t * 1.3 + seed * 7.1), rough = hash(spell * 1.37 + seed * 31.7) < 0.35 + 0.4 * k;
  if (!rough) return level;
  const r = hash(Math.floor(t * 13 + seed * 3.3) * 0.731 + seed * 17.3);
  if (r < 0.3 + 0.25 * k) return 0;
  return r > 0.8 ? Math.min(1, level * 1.35) : level * (0.55 + 0.5 * r);
}


export const CODE = { cracked: 1, failing: 8, dead: 24, stripped: 32 } as const;
const span = (a: number, lo: number, hi: number, from: number, n: number) => from + Math.min(n - 1, Math.max(0, Math.floor(((a - lo) / (hi - lo)) * n)));
export function codeOf(a: number) {
  const s = stageOf(a);
  return s === 0 ? 0 : s === 1 ? span(a, CRACKS, FAILS, 1, 7) : s === 2 ? span(a, FAILS, DEAD, 8, 16) : span(a, DEAD, 1, 24, 8);
}
export const packLamp = (a: number, light: number, geo: number, stripped = false) => {
  const o = light > 0 ? Math.max(1, Math.round(clamp01(light) * 15)) : 0;
  return 1 + codeOf(a) + (stripped ? CODE.stripped : 0) + 64 * (o + 16 * geo);
};

export const GRID = { x: 0.015, y: 0.02, y0: 0.2, w: 0.025, h: 0.02, z: 0.08 } as const;
const q = (v: number, most: number) => Math.min(most, Math.max(0, Math.round(v)));
export function packBox(x0: number, x1: number, y0: number, y1: number, inset: number, out: Uint16Array | number[], at: number) {
  const z = q(inset / GRID.z, 15);
  out[at] = q(((x0 + x1) / 2) / GRID.x, 127) + 128 * (q(((x1 - x0) / 2) / GRID.w, 15) + 16 * (z & 3));
  out[at + 1] = q(((y0 + y1) / 2 - GRID.y0) / GRID.y, 127) + 128 * (q(((y1 - y0) / 2) / GRID.h, 15) + 16 * (z >> 2));
}
