import { SURF, isBrick, isLimestone } from '../mesh.ts';
import { easeForPaint } from '../realism/fvl/scan-pick/vivid-paint.ts';

export const BRICK_ALBEDO = {
  lightScale: 1,

  pivot: 0.12,
  gain: 0.5,
  contrast: 0.85,
  minGain: 0.4,

  chroma: 0.72,
  chromaRef: 2,

  sat: [0.1, 0.3] as [number, number],
  hue: [-40, -15, 24, 40] as [number, number, number, number],
  paleFrom: [0.24, 0.45] as [number, number],
  pale: 0.25,

  buffGain: 0.5,
  buffChroma: 1.05,
  buffSat: [0.1, 0.22, 0.55, 0.7] as [number, number, number, number],
  buffHue: [22, 32, 48, 60] as [number, number, number, number],
  buffFrom: [0.14, 0.24, 0.62, 0.8] as [number, number, number, number],

  stoneGain: 0.57,
  stoneKnee: 0.2,
  stoneChroma: 1.15,
  stoneVivid: [0.35, 0.5] as [number, number],
};

export type BrickAlbedo = typeof BRICK_ALBEDO;
type RGB = [number, number, number];

const toLight = (v: number) => (v / 255) ** 2.2;
const toByte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) ** (1 / 2.2) * 255);
const unpack = (c: number): RGB => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const luma = ([r, g, b]: RGB) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const window4 = ([a, b, c, d]: number[], x: number) => ramp(a, b, x) * (1 - ramp(c, d, x));
const hueOf = (r: number, g: number, b: number, d: number) => (r >= b ? (60 * (g - b)) / d : (60 * (r - g)) / d - 120);

export function clayness([r, g, b]: RGB, k: BrickAlbedo = BRICK_ALBEDO) {
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (d <= 0 || r < g) return 0;
  const warm = window4(k.hue, hueOf(r, g, b, d)) * ramp(k.sat[0], k.sat[1], d / mx);
  const y = luma([toLight(r), toLight(g), toLight(b)]);
  return warm * (1 - (1 - k.pale) * ramp(k.paleFrom[0], k.paleFrom[1], y));
}

export function buffness([r, g, b]: RGB, k: BrickAlbedo = BRICK_ALBEDO) {
  const mx = Math.max(r, g, b), d = mx - Math.min(r, g, b);
  if (d <= 0 || r < g) return 0;
  const y = luma([toLight(r), toLight(g), toLight(b)]);
  return window4(k.buffHue, hueOf(r, g, b, d)) * window4(k.buffSat, d / mx) * window4(k.buffFrom, y);
}

function factors(c: RGB, k: BrickAlbedo): [gain: number, chroma: number] {
  const [gain, chroma] = clay(c, k), buff = buffness(c, k);
  if (buff <= 0) return [gain, chroma];
  const w = (1 - clayness(c, k)) * buff;
  return [gain * (k.buffGain / k.lightScale) ** w, chroma * (1 + (k.buffChroma - 1) * w)];
}

function clay(c: RGB, k: BrickAlbedo): [gain: number, chroma: number] {
  const w = clayness(c, k);
  if (w <= 0) return [1, 1];
  const l = c.map(toLight) as RGB, y = Math.max(luma(l), 1e-4);
  const gain = Math.max(k.minGain, (k.gain * (y / k.pivot) ** (k.contrast - 1)) / k.lightScale);
  const spread = (Math.max(...l) - Math.min(...l)) / y;
  const q = Math.max(0.05, k.chroma), chroma = q >= 1 ? q : 1 / (1 + ((1 - q) / q) * (spread / k.chromaRef));
  return [gain ** w, 1 + (chroma - 1) * w];
}

function apply(l: RGB, [gain, chroma]: [number, number]): RGB {
  const y = luma(l);
  return l.map((v) => Math.max(0, y + (v - y) * chroma) * gain) as RGB;
}

function stone(c: RGB, k: BrickAlbedo): [gain: number, chroma: number] {
  const y = luma(c.map(toLight) as RGB), knee = k.stoneKnee, gain = k.stoneGain / k.lightScale;
  if (y <= knee || gain >= 1 || knee >= 0.5) return [1, 1];
  const mx = Math.max(...c), w = 1 - ramp(k.stoneVivid[0], k.stoneVivid[1], (mx - Math.min(...c)) / mx);
  if (w <= 0) return [1, 1];
  const p = Math.max(0.05, Math.log((0.5 * gain) / knee) / Math.log(0.5 / knee));
  return [(knee * (y / knee) ** p / y) ** w, 1 + (k.stoneChroma - 1) * w * ramp(knee, knee + 0.1, y)];
}

const cache = new Map<number, number>(), stones = new Map<number, number>(), paints = new Map<number, number>();
const brickOn = (c: RGB, s: number) => (s === SURF.brick_painted ? easeForPaint(c, factors(c, BRICK_ALBEDO)) : factors(c, BRICK_ALBEDO));
export function albedo(c: number, s: number): number {
  const cut = !isBrick(s);
  if (cut && !isLimestone(s)) return c;
  const held = cut ? stones : s === SURF.brick_painted ? paints : cache;
  let out = held.get(c);
  if (out === undefined) {
    const v = unpack(c), f = cut ? stone(v, BRICK_ALBEDO) : brickOn(v, s);
    if (f[0] === 1 && f[1] === 1) out = c;
    else { const [r, g, b] = apply(v.map(toLight) as RGB, f).map(toByte); out = (r << 16) | (g << 8) | b; }
    if (held.size < 20000) held.set(c, out);
  }
  return out;
}

export function calibrateTints(c: Uint8Array, out: Uint8Array = c.slice()): Uint8Array {
  let last = -1, on = -1, now = 0;
  for (let i = 0; i < c.length; i += 4) {
    const s = c[i + 3];
    if (!isBrick(s) && !isLimestone(s)) continue;
    const v = (c[i] << 16) | (c[i + 1] << 8) | c[i + 2];
    if (v !== last || s !== on) { last = v; on = s; now = albedo(v, s); }
    out[i] = now >> 16; out[i + 1] = (now >> 8) & 255; out[i + 2] = now & 255;
  }
  return out;
}

const ROW = 32, TRIM_AT = 8, ACCENT_AT = 28;
const seen = new WeakMap<Float32Array, Set<number>>();

export function calibrateStyles({ f, c }: { f: Float32Array; c: Uint8Array }, table: { data: Float32Array; tex: { needsUpdate: boolean }; rewrote?(id: number): void }) {
  let done = seen.get(table.data);
  if (!done) seen.set(table.data, (done = new Set()));
  const T = table.data;
  let prev = 0;
  for (let v = 0, n = c.length / 4; v < n; v++) {
    const id = Math.floor(f[v * 10 + 9]);
    const s = c[v * 4 + 3];
    if (id === prev || !(id > 0) || (id + 1) * ROW > T.length || !(isBrick(s) || isLimestone(s))) continue;
    prev = id;
    if (done.has(id)) continue;
    done.add(id);
    const cut = !isBrick(s), wall: RGB = [c[v * 4], c[v * 4 + 1], c[v * 4 + 2]], k = cut ? stone(wall, BRICK_ALBEDO) : brickOn(wall, s);
    if (k[0] === 1 && k[1] === 1) continue;
    for (const at of [TRIM_AT, ACCENT_AT]) {
      if (cut && at === TRIM_AT) continue;
      const o = id * ROW + at, l: RGB = [T[o], T[o + 1], T[o + 2]], b = l.map(toByte) as RGB;
      const scale = b[0] / Math.max(wall[0], 1), reach = at === TRIM_AT ? 0.05 : 0.5;
      if (scale < 1 - reach || scale > 1.05 || b.some((x, i) => Math.abs(x - wall[i] * scale) > 3)) continue;
      T.set(apply(l, k), o);
      if (table.rewrote) table.rewrote(id); else table.tex.needsUpdate = true;
    }
  }
}

export const uncalibrate = (table: { data: Float32Array }, id: number) => { seen.get(table.data)?.delete(id); };

export const paintedTrim = (w: { trim: number; cut?: number }) => (w.cut ? albedo(w.trim, SURF.dressed) : w.trim);
