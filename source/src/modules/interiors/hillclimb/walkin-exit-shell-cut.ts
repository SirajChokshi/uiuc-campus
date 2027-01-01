import * as THREE from 'three/webgpu';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type ArrOf = new (n: number) => THREE.TypedArray;

const BLEND = /^(position|normal|tangent|uv\d?|color)$/;

export function cuttable(g: THREE.BufferGeometry) {
  if (Object.keys(g.morphAttributes).length) return false;
  const n = g.attributes.position.count;
  for (const k in g.attributes) {
    const a = g.attributes[k] as THREE.InstancedBufferAttribute & { isFloat16BufferAttribute?: boolean; data?: { isInstancedInterleavedBuffer?: boolean } };
    if (a.isInstancedBufferAttribute || a.data?.isInstancedInterleavedBuffer || a.isFloat16BufferAttribute || (a as unknown as THREE.StorageBufferAttribute).isStorageBufferAttribute || !a.array?.length || a.count < n) return false;
  }
  return true;
}

export class Cuts {
  src: number[] = []; w: number[] = [];
  get tris() { return this.src.length / 9; }

  add(i0: number, i1: number, i2: number, d: ArrayLike<number>) {
    const poly: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const m = (k + 1) % 3, a = [0, 0, 0];
      a[k] = 1;
      if (d[k] >= 0) poly.push(a);
      if ((d[k] >= 0) !== (d[m] >= 0)) { const u = d[k] / (d[k] - d[m]), b = [0, 0, 0]; b[k] = 1 - u; b[m] = u; poly.push(b); }
    }
    for (let k = 1; k + 1 < poly.length; k++) for (const c of [poly[0], poly[k], poly[k + 1]]) { this.src.push(i0, i1, i2); this.w.push(c[0], c[1], c[2]); }
  }
}

export function cutGeometry(g: THREE.BufferGeometry, C: Cuts): THREE.BufferGeometry {
  const n = C.src.length / 3, out = new THREE.BufferGeometry(), shared = new Map<THREE.InterleavedBuffer, THREE.InterleavedBuffer>();
  for (const [name, a] of Object.entries(g.attributes) as [string, Attr][]) {
    const il = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute) : null;
    let o: Attr, src: THREE.TypedArray, dst: THREE.TypedArray, st: number, off: number;
    if (il) {
      let b = shared.get(il.data);
      if (!b) shared.set(il.data, (b = new THREE.InterleavedBuffer(new (il.data.array.constructor as ArrOf)(n * il.data.stride), il.data.stride)));
      o = new THREE.InterleavedBufferAttribute(b, il.itemSize, il.offset, il.normalized);
      src = il.data.array; dst = b.array; st = b.stride; off = il.offset;
    } else {
      const s = a as THREE.BufferAttribute, c = new THREE.BufferAttribute(new (s.array.constructor as ArrOf)(n * s.itemSize), s.itemSize, s.normalized);
      c.gpuType = s.gpuType; o = c; src = s.array; dst = c.array; st = s.itemSize; off = 0;
    }
    o.name = a.name; out.setAttribute(name, o);
    const float = dst instanceof Float32Array, blend = BLEND.test(name) && (float || a.normalized);
    for (let i = 0; i < n; i++) {
      const k = i * 3, w0 = C.w[k], w1 = C.w[k + 1], w2 = C.w[k + 2], v0 = C.src[k] * st + off, v1 = C.src[k + 1] * st + off, v2 = C.src[k + 2] * st + off, d = i * st + off;
      const near = w0 >= w1 && w0 >= w2 ? v0 : w1 >= w2 ? v1 : v2;
      for (let c = 0; c < a.itemSize; c++) {
        if (!blend) { dst[d + c] = src[near + c]; continue; }
        const v = src[v0 + c] * w0 + src[v1 + c] * w1 + src[v2 + c] * w2;
        dst[d + c] = float ? v : Math.round(v);
      }
    }
  }
  out.name = g.name;
  out.computeBoundingBox(); out.computeBoundingSphere();
  return out;
}
