import { clamp, noise, smooth } from '../util.ts';
import type { Body } from './water-site.ts';

export const TURF = 16;
export const turfFace = (k: number) => TURF + Math.round(clamp(k, 0, 1) * 200);

export function wear(b: Body, x: number, z: number) {
  const n = noise(x / 11, z / 11, 43) * 0.7 + noise(x / 3.1, z / 3.1, 44) * 0.3;
  const bias = b.edge === 'mown' ? -0.2 : b.kind === 'creek' ? 0.04 : b.kind === 'garden' ? -0.14 : b.kind === 'lake' ? -0.04 : -0.08;
  return smooth(0.42, 0.68, n + bias);
}

export function shoreWidth(b: Body, x: number, z: number) {
  const full = b.edge === 'mown' ? 0.6 : b.kind === 'lake' || b.kind === 'creek' ? 1.8 : 1.3;
  return 0.6 + (full - 0.6) * wear(b, x, z);
}

export const kept = (b: Body) => b.terraces || b.edge === 'stone';

export const mownDepth = (b: Body, d: number) => b.depth * (1 - 0.75 * Math.exp(-Math.max(d, 0) / (b.shelf * 0.3)));
