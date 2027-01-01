

export const SETS = ['bed_mix_a', 'bed_mix_b'] as const;
export type BedSet = (typeof SETS)[number];
export const isSet = (k: string): k is BedSet => k === SETS[0] || k === SETS[1];

export const EVERGREEN = 0, LEAFY = 1, GRASS = 2, HOSTA = 3, BLOOM = 4;
export const SLOTS = 5;

export const REACH: [number, number][] = [[0.72, 0.95], [0.7, 1.2], [0.5, 1.0], [0.5, 0.48], [0.52, 0.62]];

export interface Pose { x: number; z: number; w: number; h: number }

export const X0 = -1.24, XSTEP = 0.08, Z0 = -0.8, ZSTEP = 0.1;
export const W0 = 0.5, WSTEP = 0.06;
export const K0 = 0.72, KSTEP = 0.1;

const q = (v: number, o: number, s: number, n: number) => Math.max(0, Math.min(n - 1, Math.round((v - o) / s)));

function code(p: Pose | null | undefined) {
  if (!p || p.w <= 0) return 0;
  const w = q(p.w, W0, WSTEP, 15) + 1, k = q(p.h / (W0 + (w - 1) * WSTEP), K0, KSTEP, 8);
  return q(p.x, X0, XSTEP, 32) + q(p.z, Z0, ZSTEP, 16) * 32 + w * 512 + k * 8192;
}
function pose(c: number): Pose | null {
  const w = Math.floor(c / 512) % 16;
  if (!w) return null;
  const s = W0 + (w - 1) * WSTEP;
  return { x: X0 + (c % 32) * XSTEP, z: Z0 + (Math.floor(c / 32) % 16) * ZSTEP, w: s, h: s * (K0 + Math.floor(c / 8192) * KSTEP) };
}
export const snapped = (p: Pose) => pose(code(p))!;

export const WORD = 20;
const SPAN = 2 ** WORD;

export interface Packed { sx: number; sy: number; sz: number; seed: number }

export function pack(poses: readonly (Pose | null | undefined)[]): Packed {
  const c = Array.from({ length: SLOTS }, (_, i) => code(poses[i]));
  const words = [0, 1, 2, 3].map((i) => {
    const used = i * 4, left = 16 - used;
    return Math.floor(c[i] / 2 ** used) + (c[i + 1] % 2 ** (used + 4)) * 2 ** left;
  });
  const s = (w: number) => 0.5 + w / (2 * SPAN);
  return { sx: s(words[0]), sy: s(words[1]), sz: s(words[2]), seed: words[3] / SPAN };
}

export function unpack(p: Packed): (Pose | null)[] {
  const s = (v: number) => Math.round((Math.abs(v) - 0.5) * 2 * SPAN);
  const w = [s(p.sx), s(p.sy), s(p.sz), Math.round(p.seed * SPAN)];
  const c = [w[0] % 65536];
  for (let i = 1; i < 4; i++) c.push(Math.floor(w[i - 1] / 2 ** (20 - i * 4)) + (w[i] % 2 ** (16 - i * 4)) * 2 ** (i * 4));
  c.push(Math.floor(w[3] / 16));
  return c.map(pose);
}

export const markSlot = (slot: number, gloss: number) => -(1 + 2 * slot + Math.min(0.99, Math.max(0, gloss)));
export const slotOf = (g: number) => Math.floor((-g - 1) / 2);

export const PRESSED = 0.3;
export function flatten<T extends Packed & { kind: string }>(c: T): T | null {
  return isSet(c.kind) ? { ...c, sy: -Math.abs(c.sy) } : null;
}

const moved = new Map<string, object>(), spots = new WeakMap<object, [number, number]>();
const spotKey = (x: number, z: number) => `${Math.round(x * 10)},${Math.round(z * 10)}`;
export function standAt(p: object, x: number, z: number) { moved.set(spotKey(x, z), p); spots.set(p, [x, z]); }
export function forget(p: object) { const s = spots.get(p); if (s) { moved.delete(spotKey(s[0], s[1])); spots.delete(p); } }
export function stoodAt<T extends object>(x: number, z: number): T | undefined {
  if (!moved.size) return undefined;
  for (const dx of [0, -0.05, 0.05]) for (const dz of [0, -0.05, 0.05]) { const p = moved.get(spotKey(x + dx, z + dz)); if (p) return p as T; }
  return undefined;
}
export function spotOf(p: { x: number; z: number }) { const s = spots.get(p); return s ? { x: s[0], z: s[1] } : p; }
