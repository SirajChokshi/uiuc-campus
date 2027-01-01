import type * as THREE from 'three/webgpu';
import { withPixels } from '../../../../core/shared-images.ts';

export type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export const inner = (a: Attr) => (a as THREE.InterleavedBufferAttribute).data as THREE.InterleavedBuffer | undefined;
export function readable(a: Attr | null | undefined): a is Attr {
  if (!a) return false;
  const b = inner(a), arr = b ? b.array : a.array;
  return !!arr && arr.length >= a.count * (b ? b.stride : a.itemSize);
}
export function flat(a: Attr, k: number) {
  const out = new Float32Array(a.count * k), b = inner(a), arr = b ? b.array : a.array;
  if (arr instanceof Float32Array && !a.normalized) {
    const st = b ? b.stride : a.itemSize, off = b ? (a as THREE.InterleavedBufferAttribute).offset : 0, m = Math.min(k, a.itemSize);
    for (let i = 0; i < a.count; i++) for (let c = 0; c < m; c++) out[i * k + c] = arr[i * st + off + c];
  } else for (let i = 0; i < a.count; i++) for (let c = 0; c < k; c++) out[i * k + c] = c < a.itemSize ? a.getComponent(i, c) : 0;
  return out;
}

export const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });

export interface Pixels { d: ArrayLike<number>; w: number; h: number; flip: boolean }
export function texel(p: Pixels, u: number, v: number) {
  if (u < 0 || u > 1) u -= Math.floor(u);
  if (v < 0 || v > 1) v -= Math.floor(v);
  if (p.flip) v = 1 - v;
  return (Math.min(p.h - 1, Math.floor(v * p.h)) * p.w + Math.min(p.w - 1, Math.floor(u * p.w))) * 4;
}

type Img = { width: number; height: number; data?: ArrayLike<number> };
export async function pixelsOf(t: THREE.Texture | null | undefined, most = 512): Promise<Pixels | null> {
  const img = (t?.source?.data ?? t?.image) as Img | undefined;
  if (!t || !img?.width || !img.height) return null;
  if (img.data) return (t as THREE.CompressedTexture).isCompressedTexture || img.data.length < img.width * img.height * 4 ? null : { d: img.data, w: img.width, h: img.height, flip: t.flipY };
  if (typeof document === 'undefined') return null;
  try {
    return await withPixels(t.source, img as unknown as ImageBitmap, (src) => {
      const k = Math.min(1, most / Math.max(src.width, src.height)), w = Math.max(1, Math.round(src.width * k)), h = Math.max(1, Math.round(src.height * k));
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d', { willReadFrequently: true });
      if (!g) return null;
      g.drawImage(src, 0, 0, w, h);
      return { d: g.getImageData(0, 0, w, h).data, w, h, flip: t.flipY };
    });
  } catch { return null; }
}
