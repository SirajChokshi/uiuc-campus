import * as THREE from 'three/webgpu';
import type { Outfit } from '../types.ts';

export const FABRIC = { jersey: 0, denim: 1, knit: 2, leather: 3, nylon: 4, poplin: 6 } as const;
export const CUFF = { hem: 0, rib: 1, band: 2, open: 3, rolled: 4 } as const;
export const PATTERN = { none: 0, stripes: 1, plaid: 2, trim: 3, edge: 4 } as const;
export const BANDS = 32;

export interface Dress extends Outfit {
  own: boolean;
  girth: number;
  answer: number; living: number; scatter: number;
  cut: string;
  fabric: number;
  cuff: number;
  loose: number;
  rough: number;
  pattern: number;
  accent: THREE.Color;
  bands: Float32Array;
}

export function makeDress(): Dress {
  return { key: '', female: false, skin: new THREE.Color(0.45, 0.24, 0.15), cloth: new THREE.Color(0.1, 0.12, 0.2), sleeve: 1,
    own: false, girth: 0, answer: 0, living: 0, scatter: 1, cut: '', fabric: FABRIC.jersey, cuff: CUFF.rib, loose: 0.5, rough: 0.88, pattern: PATTERN.none, accent: new THREE.Color(0.8, 0.8, 0.8), bands: new Float32Array(BANDS * 3) };
}

export function fillBands(d: Dress, c: THREE.Color) { for (let i = 0; i < BANDS; i++) c.toArray(d.bands, i * 3); }

export function dressOf(o: Outfit): Dress {
  const d = o as Partial<Dress>;
  if (d.bands && d.cut !== undefined) return o as Dress;
  const out = makeDress();
  out.key = o.key; out.female = o.female; out.skin.copy(o.skin); out.cloth.copy(o.cloth); out.sleeve = o.sleeve;
  out.cuff = o.sleeve > 0.85 ? CUFF.rib : CUFF.hem;
  fillBands(out, o.cloth);
  out.cut = cutOf(out);
  return out;
}
export const cutOf = (d: Dress) => `${Math.round(d.sleeve * 50)}|${d.cuff}|${Math.round(d.loose * 5)}|${d.fabric}`;
