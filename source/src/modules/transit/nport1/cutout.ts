import * as THREE from 'three/webgpu';
import type { Shape } from '../realism/kit.ts';

export interface Span { g: THREE.BufferGeometry; start: number; count: number }
type Index = Uint16Array | Uint32Array;
const saved = new WeakMap<THREE.BufferGeometry, Index>();
const original = (g: THREE.BufferGeometry) => saved.get(g) ?? (g.index!.array as Index);

export function hideSpan({ g, start, count }: Span, hide: boolean) {
  const arr = g.index!.array as Index;
  let orig = saved.get(g);
  if (!orig) { if (!hide) return; saved.set(g, (orig = arr.slice())); }
  if (hide) arr.fill(orig[start], start, start + count); else arr.set(orig.subarray(start, start + count), start);
  g.index!.addUpdateRange(start, count);
  g.index!.needsUpdate = true;
}

export function cutSpan({ g, start, count }: Span, inv: THREE.Matrix4) {
  const arr = original(g), remap = new Map<number, number>(), idx = new Uint32Array(count);
  for (let i = 0; i < count; i++) {
    const v = arr[start + i];
    let k = remap.get(v);
    if (k === undefined) remap.set(v, (k = remap.size));
    idx[i] = k;
  }
  const out = new THREE.BufferGeometry();
  for (const [name, at] of Object.entries(g.attributes)) {
    const a = at as THREE.BufferAttribute, n = a.itemSize, src = a.array, dst = new (src.constructor as Uint8ArrayConstructor)(remap.size * n);
    for (const [v, k] of remap) for (let j = 0; j < n; j++) dst[k * n + j] = src[v * n + j];
    const made = new THREE.BufferAttribute(dst, n, a.normalized);
    made.gpuType = a.gpuType;
    out.setAttribute(name, made);
  }
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  out.applyMatrix4(inv);
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}

const TOL = 0.01;

export function findShape(g: THREE.BufferGeometry, s: Shape, x: number, z: number, dx: number, dz: number): (Span & { y: number }) | null {
  const P = g.attributes.position.array, I = original(g), q = s.pos, n = q.length / 3;
  const X = (i: number) => x + q[i * 3] * dx - q[i * 3 + 2] * dz, Z = (i: number) => z + q[i * 3] * dz + q[i * 3 + 2] * dx;
  const x0 = X(0), z0 = Z(0), total = P.length / 3;
  for (let v = 0; v + n <= total; v++) {
    if (Math.abs(P[v * 3] - x0) > TOL || Math.abs(P[v * 3 + 2] - z0) > TOL) continue;
    let ok = true;
    for (let k = 1; k <= 8 && ok; k++) { const i = Math.floor(((n - 1) * k) / 8); ok = Math.abs(P[(v + i) * 3] - X(i)) < TOL && Math.abs(P[(v + i) * 3 + 2] - Z(i)) < TOL; }
    if (!ok) continue;
    let lo = 0;
    while (lo < I.length && I[lo] < v) lo++;
    const count = s.idx.length;
    if (lo + count > I.length || I[lo] !== v + s.idx[0] || I[lo + count - 1] !== v + s.idx[count - 1]) continue;
    return { g, start: lo, count, y: P[v * 3 + 1] - q[1] };
  }
  return null;
}

export function findFaces(g: THREE.BufferGeometry, x: number, z: number, reach = 0.8): Span | null {
  const P = g.attributes.position.array, F = g.attributes.face.array, I = original(g);
  const mine = (t: number) => { const v = I[t]; return F[v * 4] === 0 && Math.abs(P[v * 3] - x) < reach && Math.abs(P[v * 3 + 2] - z) < reach; };
  let start = -1, end = -1;
  for (let t = 0; t < I.length; t += 3) {
    if (mine(t)) { if (start < 0) start = t; end = t + 3; } else if (start >= 0) break;
  }
  return start < 0 ? null : { g, start, count: end - start };
}
