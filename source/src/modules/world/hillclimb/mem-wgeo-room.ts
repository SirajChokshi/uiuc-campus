import * as THREE from 'three/webgpu';

const LEAST_VERTICES = 4096, LEAST_INDICES = 8192;

export const vertexRoom = (need: number, grow: number, cap: number, full: number) =>
  Math.max(LEAST_VERTICES, Math.ceil(need * grow), Math.min(full, cap * 2));

export const indexRoom = (need: number, most = Infinity) => Math.max(LEAST_INDICES, Math.min(Math.ceil(need * 1.3), Math.max(need, most)));

export function resizeIndex(g: THREE.BufferGeometry, n: number): Uint32Array<ArrayBuffer> {
  const old = g.index, index = new Uint32Array(n), next = new THREE.BufferAttribute(index, 1);
  if (old) { next.version = old.version + 1; old.dispose(); }
  g.setIndex(next);
  return index;
}

export const narrowIndex = (idx: Uint32Array, vertices: number): Uint32Array | Uint16Array => (vertices < 65535 ? Uint16Array.from(idx) : idx);
