import type { Matrix4 } from 'three';

export function putMatrix(m: Matrix4, out: ArrayLike<number>, o: number) {
  const e = m.elements, a = out as Float32Array;
  for (let i = 0; i < 16; i++) a[o + i] = e[i];
}
