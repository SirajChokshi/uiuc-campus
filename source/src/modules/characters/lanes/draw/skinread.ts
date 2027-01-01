import type * as THREE from 'three/webgpu';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function skinValues(a: Attr, from = 0, to = a.count): Float32Array {
  const i = a as THREE.InterleavedBufferAttribute, src = a.array as Float32Array;
  if (!i.isInterleavedBufferAttribute) return src.subarray(from * 4, to * 4);
  const out = new Float32Array((to - from) * 4), s = i.data.stride;
  for (let v = from, o = 0, k = from * s + i.offset; v < to; v++, o += 4, k += s) { out[o] = src[k]; out[o + 1] = src[k + 1]; out[o + 2] = src[k + 2]; out[o + 3] = src[k + 3]; }
  return out;
}
