import type * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';

export interface Shell { lods: readonly (readonly { geo: THREE.BufferGeometry }[])[] }
export interface Spot { y: number; z: number }

const BINS = 96;
const EDGE = Math.tan((32 * Math.PI) / 180) * (1 - 2 * 0.17);
const CLEAR = 0.14;

const fitted = new WeakMap<object, Spot | null>();

export function profile(parts: Shell['lods'][number], length: number): Float32Array {
  const top = new Float32Array(BINS), half = length / 2, step = length / BINS;
  const put = (z: number, y: number) => { const b = Math.floor((z + half) / step); if (b >= 0 && b < BINS && y > top[b]) top[b] = y; };
  const cut = (az: number, ay: number, bz: number, by: number) => {
    const n = Math.max(1, Math.ceil(Math.abs(bz - az) / (step / 2)));
    for (let i = 0; i <= n; i++) put(az + ((bz - az) * i) / n, ay + ((by - ay) * i) / n);
  };
  for (const { geo } of parts) {
    const P = geo.attributes.position as THREE.InterleavedBufferAttribute | undefined, I = geo.index?.array;
    if (!P || !I) continue;
    const A = P.array as ArrayLike<number>, s = P.data ? P.data.stride : P.itemSize, o = P.data ? P.offset : 0;
    const rig = geo.attributes.rig as THREE.InterleavedBufferAttribute | undefined, code = rig?.data ? rig.offset + 3 : -1;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const a = I[t] * s + o, b = I[t + 1] * s + o, c = I[t + 2] * s + o;
      if (code >= 0 && A[a + code - o] !== 0) continue;
      const xa = A[a], xb = A[b], xc = A[c];
      if ((xa > 0 && xb > 0 && xc > 0) || (xa < 0 && xb < 0 && xc < 0)) continue;
      let z0 = NaN, y0 = 0;
      for (let e = 0; e < 3; e++) {
        const p = e === 0 ? a : e === 1 ? b : c, q = e === 0 ? b : e === 1 ? c : a, xp = A[p], xq = A[q];
        if ((xp < 0) === (xq < 0)) continue;
        const k = xp / (xp - xq), y = A[p + 1] + (A[q + 1] - A[p + 1]) * k, z = A[p + 2] + (A[q + 2] - A[p + 2]) * k;
        if (z0 === z0) { cut(z0, y0, z, y); break; }
        z0 = z; y0 = y;
      }
    }
  }
  return top;
}

export function fit(top: Float32Array, size: V3, seat: V3, down: number): Spot | null {
  const half = size.z / 2, step = size.z / BINS, zAt = (b: number) => (b + 0.5) * step - half;
  const slope = Math.tan(Math.atan(EDGE) + down);
  let nose = 0;
  while (nose < BINS && top[nose] < size.y * 0.3) nose++;
  if (nose > BINS / 4) return null;
  let roof = nose;
  for (let b = nose; b < BINS && zAt(b) < seat.z + 0.3; b++) if (top[b] > top[roof]) roof = b;
  const lip = Math.min(roof, nose + Math.round(0.2 / step));
  let foot = -1, deep = 0.03;
  for (let b = lip + 1; b < roof; b++) {
    const line = top[lip] + ((top[roof] - top[lip]) * (b - lip)) / (roof - lip);
    if (line - top[b] > deep) { deep = line - top[b]; foot = b; }
  }
  const smooth = foot < 0 && size.y < 1.7 && top[lip] < size.y * 0.65;
  if (!smooth && (foot < 0 || zAt(foot) - zAt(nose) < 0.6)) return null;
  const reach = smooth ? 1.2 : Math.min(zAt(foot) - zAt(nose), 1.4);
  let best: Spot | null = null, least = Infinity, miss = 0;
  for (let back = -0.3; back <= 0.5; back += 0.05) {
    const z = Math.min(zAt(nose) + reach + back, seat.z - 0.6);
    let y = -Infinity, floor = 0;
    for (let b = nose; b < BINS && zAt(b) < z + 0.15; b++) {
      if (zAt(b) < z - 0.3) y = Math.max(y, top[b] + (z - zAt(b)) * slope);
      if (zAt(b) > z - 0.3) floor = Math.max(floor, top[b]);
    }
    const over = Math.max(0, Math.max(floor + CLEAR, seat.y + 0.6) - y), cost = over * 4 + Math.abs(back + 0.1) * 0.1 + Math.max(0, y - (seat.y + 0.85)) * 0.5;
    if (cost < least) { least = cost; miss = over; best = { y: Math.min(y + over, size.y + 0.1), z }; }
  }
  return miss > 0.1 ? null : best;
}

export function bonnetSpot(shell: Shell | undefined, size: V3, seat: V3 | undefined, down: number): Spot | null {
  if (!shell?.lods?.length || !seat) return null;
  let s = fitted.get(shell);
  if (s === undefined) {
    const parts = shell.lods[1] ?? shell.lods[0];
    s = parts?.length ? fit(profile(parts, size.z), size, seat, down) : null;
    fitted.set(shell, s);
  }
  return s;
}
