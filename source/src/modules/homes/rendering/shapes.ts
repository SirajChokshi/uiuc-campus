import type * as THREE from 'three/webgpu';

export interface Shape { pos: Float32Array | Float64Array; idx: Uint16Array | Uint32Array | null }

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

export function shapeOf(g: THREE.BufferGeometry): Shape {
  const P = g.attributes.position as Attr, n = P.count, A = P.array;
  let pos: Shape['pos'];
  if (!(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && A instanceof Float32Array && P.itemSize === 3) pos = A.slice(0, n * 3);
  else {
    pos = A instanceof Float32Array ? new Float32Array(n * 3) : new Float64Array(n * 3);
    for (let i = 0; i < n; i++) { pos[i * 3] = P.getX(i); pos[i * 3 + 1] = P.getY(i); pos[i * 3 + 2] = P.getZ(i); }
  }
  const I = g.index?.array;
  return { pos, idx: !I ? null : I instanceof Uint16Array || I instanceof Uint32Array ? I.slice() : Uint32Array.from(I) };
}

export function buffersOf(shapes: Iterable<Shape>) {
  const out = new Set<ArrayBuffer>();
  for (const s of shapes) { out.add(s.pos.buffer as ArrayBuffer); if (s.idx) out.add(s.idx.buffer as ArrayBuffer); }
  return [...out];
}
