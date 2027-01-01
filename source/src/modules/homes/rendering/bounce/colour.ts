import type * as THREE from 'three/webgpu';
import { sharedEntry } from '../../../../core/shared-images.ts';
import { encodedOf } from '../../../../core/texel-fit.ts';

export type RGB = [number, number, number];
const EDGE = 8;
const lin = (v: number) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };

const GUESS: [RegExp, RGB][] = [
  [/brick|masonry|terracotta/i, [0.24, 0.1, 0.07]],
  [/grass|lawn|turf|sod/i, [0.1, 0.14, 0.06]],
  [/mulch|soil|dirt|earth/i, [0.12, 0.08, 0.05]],
  [/wood|timber|plank|board|deck/i, [0.25, 0.18, 0.12]],
  [/asphalt|tar|shingle|roof/i, [0.1, 0.1, 0.1]],
  [/concrete|cement|pav|stone|slab|stucco|siding|render/i, [0.36, 0.35, 0.33]],
];
const guess = (name: string): RGB => GUESS.find(([r]) => r.test(name))?.[1] ?? [0.3, 0.3, 0.3];

let pad: OffscreenCanvasRenderingContext2D | null = null;
function average(img: CanvasImageSource): RGB | null {
  pad ??= new OffscreenCanvas(EDGE, EDGE).getContext('2d', { willReadFrequently: true });
  if (!pad) return null;
  pad.clearRect(0, 0, EDGE, EDGE); pad.drawImage(img, 0, 0, EDGE, EDGE);
  const d = pad.getImageData(0, 0, EDGE, EDGE).data, s: RGB = [0, 0, 0];
  for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) s[c] += lin(d[i + c]) / (EDGE * EDGE);
  return s;
}

const SMALL: ImageBitmapOptions = { resizeWidth: EDGE, resizeHeight: EDGE, resizeQuality: 'medium' };
export function reader(t: THREE.Texture | null): (() => Promise<RGB | null>) | null {
  if (!t || typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return null;
  const blob = encodedOf(t)?.blob ?? sharedEntry(t.source)?.file?.blob;
  if (!blob) return null;
  return async () => {
    try { const b = await createImageBitmap(blob, SMALL); try { return average(b); } finally { b.close(); } } catch { return null; }
  };
}

export function albedo(m: THREE.MeshStandardMaterial, seen: RGB | null, tint: RGB): RGB {
  const base = m.map ? seen ?? guess(m.name ?? '') : [1, 1, 1];
  const c = [base[0] * m.color.r * tint[0], base[1] * m.color.g * tint[1], base[2] * m.color.b * tint[2]];
  const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  if (l < 1e-4) return [0.08, 0.08, 0.08];
  const k = Math.min(0.55, Math.max(0.1, l)) / l;
  return [c[0] * k, c[1] * k, c[2] * k];
}
