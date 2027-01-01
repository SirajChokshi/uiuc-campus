
import * as THREE from 'three/webgpu';
import type { Merged } from '../kit/merge.ts';
import { STRIDE } from '../kit/retained.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export const partStats = { bytes: 0 };

const SHARED: Record<string, [number, number]> = { position: [3, 0], normal: [3, 3], uv: [2, 6] };

const bits = (a: ArrayLike<number>) => { const f = a as Float32Array; return new Uint32Array(f.buffer, f.byteOffset, f.length); };

function same(a: Attr, v: Uint32Array, n: number, size: number, off: number) {
  const d = (a as THREE.InterleavedBufferAttribute).data, s = d ? d.stride : size, o = d ? (a as THREE.InterleavedBufferAttribute).offset : 0;
  if (a.itemSize !== size || a.count !== n || a.normalized || !(a.array instanceof Float32Array)) return false;
  const A = bits(a.array);
  for (let i = 0; i < n; i++) for (let k = 0; k < size; k++) if (A[i * s + o + k] !== v[i * STRIDE + off + k]) return false;
  return true;
}

function share(g: THREE.BufferGeometry, v: Float32Array, ix: Uint32Array) {
  const n = v.length / STRIDE, V = bits(v), list = Object.entries(g.attributes) as [string, Attr][];
  for (const [k, a] of list) if (SHARED[k] && !same(a, V, n, ...SHARED[k])) return;
  const buf = new THREE.InterleavedBuffer(v, STRIDE), seen = new Set<object>();
  for (const [k, a] of list) {
    const d = (a as THREE.InterleavedBufferAttribute).data, b = d ?? a;
    if (!seen.has(b)) { seen.add(b); partStats.bytes += b.array.byteLength; }
    if (SHARED[k]) { g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, ...SHARED[k])); continue; }
    const own = d ? new THREE.BufferAttribute(new Float32Array(n * a.itemSize), a.itemSize) : a;
    if (d) for (let i = 0; i < n; i++) for (let j = 0; j < a.itemSize; j++) own.array[i * a.itemSize + j] = d.array[i * d.stride + (a as THREE.InterleavedBufferAttribute).offset + j];
    partStats.bytes -= own.array.byteLength;
    g.setAttribute(k, own);
  }
  const I = g.index;
  if (!I || I.array.length !== ix.length) return;
  const A = I.array;
  for (let i = 0; i < ix.length; i++) if (A[i] !== ix[i]) return;
  partStats.bytes += A.byteLength;
  I.array = ix;
}

export function shareParts(parts: readonly { geo: THREE.BufferGeometry }[], merged: Merged | undefined) {
  if (!merged || merged.pieces.length !== parts.length) return;
  parts.forEach((p, i) => share(p.geo, merged.pieces[i].v, merged.pieces[i].ix));
}
