import * as THREE from 'three/webgpu';

export type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export const S = 384;
let read: WeakMap<object, Uint8ClampedArray | null> | null = null;
export function pixels(map: THREE.Texture | null | undefined) {
  const img = (map?.source?.data ?? map?.image) as (CanvasImageSource & { width: number }) | undefined;
  if (!img?.width || typeof document === 'undefined') return null;
  if (!read) { read = new WeakMap(); queueMicrotask(() => { read = null; }); }
  if (read.has(img)) return read.get(img)!;
  const c = document.createElement('canvas'); c.width = c.height = S;
  let d: Uint8ClampedArray | null = null;
  try {
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, S, S); d = g.getImageData(0, 0, S, S).data;
  } catch {   }
  read.set(img, d);
  return d;
}
const wrap = (x: number) => (x >= 0 && x <= 1 ? x : x - Math.floor(x));
export const at = (u: number, v: number) => (Math.min(S - 1, Math.floor(wrap(v) * S)) * S + Math.min(S - 1, Math.floor(wrap(u) * S))) * 4;

export const triangles = (geo: THREE.BufferGeometry): ArrayLike<number> => geo.index?.array ?? Uint32Array.from({ length: geo.attributes.position.count }, (_, i) => i);

export function flat(a: Attr, k: number) {
  if (a.array instanceof Float32Array && a.itemSize === k && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !a.normalized) return a.array;
  const out = new Float32Array(a.count * k);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < k; c++) out[i * k + c] = c < a.itemSize ? a.getComponent(i, c) : 0;
  return out;
}

export function islands(idx: ArrayLike<number>, n: number, weld?: Float32Array) {
  const up = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => { while (up[i] !== i) { up[i] = up[up[i]]; i = up[i]; } return i; };
  for (let t = 0; t + 2 < idx.length; t += 3) { const a = find(idx[t]); up[find(idx[t + 1])] = a; up[find(idx[t + 2])] = a; }
  if (weld) {
    const seen = new Map<number, number>();
    for (let i = 0; i < n; i++) {
      const q = (c: number) => Math.round(weld[i * 3 + c] * 5000) + 16384, key = (q(0) * 32768 + q(1)) * 32768 + q(2), j = seen.get(key);
      if (j === undefined) seen.set(key, i); else up[find(i)] = find(j);
    }
  }
  return Int32Array.from({ length: n }, (_, i) => find(i));
}

export function uvGradients(P: Float32Array, U: Float32Array, idx: ArrayLike<number>) {
  const acc = new Float32Array(P.length * 2);
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const i = idx[t], j = idx[t + 1], k = idx[t + 2];
    const du1 = U[j * 2] - U[i * 2], dv1 = U[j * 2 + 1] - U[i * 2 + 1], du2 = U[k * 2] - U[i * 2], dv2 = U[k * 2 + 1] - U[i * 2 + 1], det = du1 * dv2 - du2 * dv1;
    if (Math.abs(det) < 1e-12) continue;
    const s = Math.sign(det);
    for (let c = 0; c < 3; c++) {
      const e1 = P[j * 3 + c] - P[i * 3 + c], e2 = P[k * 3 + c] - P[i * 3 + c], gu = (e1 * dv2 - e2 * dv1) * s, gv = (e2 * du1 - e1 * du2) * s;
      acc[i * 6 + c] += gu; acc[j * 6 + c] += gu; acc[k * 6 + c] += gu;
      acc[i * 6 + 3 + c] += gv; acc[j * 6 + 3 + c] += gv; acc[k * 6 + 3 + c] += gv;
    }
  }
  return acc;
}
