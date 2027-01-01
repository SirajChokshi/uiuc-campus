
import type { Kind } from './water-site.ts';

export type RGB = [number, number, number];

const PURE: RGB = [0.27, 0.057, 0.01];
const CDOM: RGB = [0.08, 0.2, 0.75];
const ALGAE: RGB = [0.45, 0.22, 1.0];
const SILT: RGB = [0.3, 0.55, 0.8];
const RETURN = 0.5;

export interface Carry {
  cdom: number; algae: number; silt: number;
  back: number;
}

export interface Optics {
  ext: RGB;
  deep: RGB;
  g: number;
  slope: number;
  stones: number; weedBed: number; foam: number; weed: number;
}

export function optics(c: Carry): { ext: RGB; deep: RGB } {
  const ext: RGB = [0, 0, 0], deep: RGB = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const a = PURE[i] + c.cdom * CDOM[i] + c.algae * ALGAE[i] + c.silt * SILT[i];
    const b = c.back * [0.95, 1, 1.08][i];
    deep[i] = (RETURN * b) / (a + b);
    ext[i] = a * 1.1 + b * 6;
  }
  return { ext, deep };
}

const make = (c: Carry, o: Omit<Optics, 'ext' | 'deep'>, haze = 1, rich = 1): Optics => {
  const { ext, deep } = optics(c), l = 0.2126 * deep[0] + 0.7152 * deep[1] + 0.0722 * deep[2];
  return { ext: ext.map((e) => e * haze) as RGB, deep: deep.map((d) => Math.max(l * 0.1, l + (d - l) * rich)) as RGB, ...o };
};

export const OPTICS: Record<Kind, Optics> = {
  pond: make({ cdom: 1.8, algae: 0.6, silt: 0.6, back: 0.1 }, { g: 0.5, slope: 0.026, stones: 0.15, weedBed: 0.6, foam: 0.2, weed: 0.25 }, 1, 1.4),
  lake: make({ cdom: 2.4, algae: 0.9, silt: 0.9, back: 0.15 }, { g: 0.5, slope: 0.022, stones: 0.3, weedBed: 0.4, foam: 0.35, weed: 0.06 }, 1, 1.7),
  creek: make({ cdom: 1.5, algae: 0.1, silt: 1.0, back: 0.11 }, { g: 0.55, slope: 0.02, stones: 0.55, weedBed: 0.25, foam: 0.3, weed: 0 }, 0.75),
  canal: make({ cdom: 1.2, algae: 0.15, silt: 0.6, back: 0.1 }, { g: 0.55, slope: 0.024, stones: 0.6, weedBed: 0.35, foam: 0.1, weed: 0 }, 0.8),
  ditch: make({ cdom: 1.6, algae: 0.4, silt: 1.1, back: 0.13 }, { g: 0.55, slope: 0.035, stones: 0.3, weedBed: 0.5, foam: 0.3, weed: 0.3 }),
  pool: { ext: [0.6, 0.1, 0.04], deep: [0.005, 0.1, 0.17], g: 0.3, slope: 0.035, stones: 0, weedBed: 0, foam: 0.05, weed: 0 },
  garden: make({ cdom: 1.6, algae: 0.5, silt: 0.5, back: 0.09 }, { g: 0.5, slope: 0.02, stones: 0.4, weedBed: 0.45, foam: 0.1, weed: 0.12 }, 1, 1.4),
};

export interface Fitted {
  ext: RGB;
  shade: RGB;
  sun: RGB;
  running: number;
}

export const FITTED: Record<Exclude<Kind, 'pool'>, Fitted> = {
  pond: { ext: [2.8, 2.5, 4.0], shade: [0.040, 0.043, 0.012], sun: [0.058, 0.064, 0.026], running: 0 },
  lake: { ext: [2.9, 2.6, 4.4], shade: [0.050, 0.047, 0.004], sun: [0.140, 0.130, 0.006], running: 0 },
  creek: { ext: [1.35, 1.2, 2.2], shade: [0.042, 0.041, 0.006], sun: [0.058, 0.056, 0.022], running: 1 },
  canal: { ext: [1.22, 1.08, 1.95], shade: [0.044, 0.042, 0.007], sun: [0.058, 0.056, 0.024], running: 1 },
  ditch: { ext: [3.0, 2.9, 4.4], shade: [0.044, 0.044, 0.010], sun: [0.070, 0.068, 0.028], running: 1 },
  garden: { ext: [2.6, 2.3, 3.6], shade: [0.040, 0.044, 0.009], sun: [0.062, 0.066, 0.018], running: 0 },
};

export function fittedBlue(o: Optics): [number, number] {
  const k = (Object.keys(FITTED) as (keyof typeof FITTED)[]).find((k) => OPTICS[k] === o);
  return k ? [FITTED[k].shade[2], FITTED[k].sun[2]] : [0, 0];
}

export const BED = {
  silt: [0.148, 0.131, 0.074] as RGB,
  gravel: [0.140, 0.128, 0.084] as RGB,
  algae: [0.066, 0.071, 0.034] as RGB,
  stone: [0.190, 0.170, 0.118] as RGB,
  shore: [0.050, 0.046, 0.032] as RGB,
  still: [0.58, 0.56, 0.58] as RGB,
  shade: [0.58, 0.56, 0.30] as RGB,
  sun: [1.58, 1.40, 1.15] as RGB,
};
export const GRAZE = 2.2, STEEP = 1.25;
export const VEIL = 0.72;
export const EASE = 0.5;
export const EASE_TINT: RGB = [1.08, 1.0, 1.4];
export const SUN_BED = 0.65, SUN_VOL = 1.2;
export const CARRY = 4;

export const carried = (shade: number, sun: number) => Math.min(shade, Math.max(0, (sun - shade * SUN_VOL) / (CARRY - SUN_VOL)));

export function fresnel(cosI: number, ior = 1.333) {
  const c = Math.min(1, Math.max(0, cosI)), g = Math.sqrt(ior * ior - 1 + c * c), a = (g - c) / (g + c), b = (c * (g + c) - 1) / (c * (g - c) + 1);
  return 0.5 * a * a * (1 + b * b);
}
