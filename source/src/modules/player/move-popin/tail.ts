import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Shell } from '../nchase/bonnet.ts';

const BAND = 0.45;
const DROP = 0.45;
const CLEAR = 0.25;

const fitted = new WeakMap<object, number>();

export function tailSpot(parts: Shell['lods'][number], p: V3): number {
  let end = p.z, blocked = false;
  const see = (y: number, z: number) => {
    if (z > end) end = z;
    if (z > p.z + 0.1 && y > p.y - (z - p.z) * DROP) blocked = true;
  };
  for (const { geo } of parts) {
    const P = geo.attributes.position as THREE.InterleavedBufferAttribute | undefined, I = geo.index?.array;
    if (!P || !I) continue;
    const A = P.array as ArrayLike<number>, s = P.data ? P.data.stride : P.itemSize, o = P.data ? P.offset : 0;
    const rig = geo.attributes.rig as THREE.InterleavedBufferAttribute | undefined, code = rig?.data ? rig.offset + 3 - o : -1;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t] * s + o, b = I[t + 1] * s + o, c = I[t + 2] * s + o;
      if (A[a + 2] < p.z && A[b + 2] < p.z && A[c + 2] < p.z) continue;
      if (code >= 0 && A[a + code] !== 0) continue;
      for (let e = 0; e < 3; e++) {
        const i = e === 0 ? a : e === 1 ? b : c, j = e === 0 ? b : e === 1 ? c : a;
        const x0 = A[i], x1 = A[j];
        if (Math.abs(x0) <= BAND) see(A[i + 1], A[i + 2]);
        for (let k = -1; k <= 1; k++) {
          const x = k * BAND;
          if ((x0 < x) === (x1 < x)) continue;
          const u = (x - x0) / (x1 - x0);
          see(A[i + 1] + (A[j + 1] - A[i + 1]) * u, A[i + 2] + (A[j + 2] - A[i + 2]) * u);
        }
      }
    }
  }
  return blocked ? end + CLEAR : p.z;
}

export function clearTail<T extends V3>(p: T, v: Vehicle, back: boolean): T {
  if (!back || p.z >= v.size.z / 2 || v.size.z < 2.8) return p;
  const shell = (v as Vehicle & { model?: Shell }).model;
  const parts = shell?.lods?.[1] ?? shell?.lods?.[0];
  if (!shell || !parts?.length) return p;
  let z = fitted.get(shell);
  if (z === undefined) fitted.set(shell, (z = tailSpot(parts, p)));
  p.z = z;
  return p;
}
