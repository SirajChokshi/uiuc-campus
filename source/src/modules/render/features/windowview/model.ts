import type { Polygon } from '../../../../core/data.ts';
import { boundsOf } from '../../../../core/geo.ts';

type Bounds = ReturnType<typeof boundsOf>;

export const SIZE = 256;
export const REACH = 1.6;

export function frameOf(polys: Polygon[]): Bounds {
  const b = boundsOf(polys.flatMap((p) => p[0])), pad = REACH + 0.5;
  return { minX: b.minX - pad, minZ: b.minZ - pad, maxX: b.maxX + pad, maxZ: b.maxZ + pad };
}

type Span = [number, number];
function spans(polys: Polygon[], z: number, xs: number[]) {
  const out: Span[] = [];
  for (const p of polys) {
    xs.length = 0;
    for (const r of p) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
      const [ax, az] = r[k], [bx, bz] = r[i];
      if (az > z !== bz > z) xs.push(ax + ((z - az) * (bx - ax)) / (bz - az));
    }
    xs.sort((u, v) => u - v);
    for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  }
  return out;
}

export function paint(data: Uint8Array, b: Bounds, polys: Polygon[], c: number) { const it = painting(data, b, polys, c); while (!it.next().done); }
export function* painting(data: Uint8Array, b: Bounds, polys: Polygon[], c: number): Generator<void> {
  const sx = (b.maxX - b.minX) / SIZE, sz = (b.maxZ - b.minZ) / SIZE, d = new Float32Array(SIZE * SIZE);
  const xs: number[] = [];
  for (let j = 0; j < SIZE; j++) {
    if ((j & 63) === 63) yield;
    const z = b.minZ + (j + 0.5) * sz;
    const cuts = spans(polys, z, xs);
    for (const [u, v] of cuts) {
      const i0 = Math.max(0, Math.floor((u - REACH - b.minX) / sx)), i1 = Math.min(SIZE - 1, Math.ceil((v + REACH - b.minX) / sx));
      for (let i = i0; i <= i1; i++) {
        const x = b.minX + (i + 0.5) * sx, gap = Math.max(u - x, x - v, 0);
        d[j * SIZE + i] = Math.max(d[j * SIZE + i], REACH - gap);
      }
    }
  }
  const n = Math.ceil(REACH / sz), out = new Float32Array(d);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    if (i === 0 && (j & 31) === 31) yield;
    let v = d[j * SIZE + i];
    for (let k = 1; k <= n && v < REACH - k * sz; k++) {
      const fall = k * sz;
      if (j >= k) v = Math.max(v, d[(j - k) * SIZE + i] - fall);
      if (j + k < SIZE) v = Math.max(v, d[(j + k) * SIZE + i] - fall);
    }
    out[j * SIZE + i] = v;
  }
  for (let k = 0; k < out.length; k++) data[k * 4 + c] = Math.round((out[k] / REACH) * 255);
}

export const EASE_IN = 0.9, EASE_OUT = 0.7;
export const ease = (now: number, want: number, dt: number) => (want > now ? Math.min(want, now + dt / EASE_IN) : Math.max(want, now - dt / EASE_OUT));
export const eased = (t: number) => t * t * (3 - 2 * t);

export const VIEW = {
  key: 0.7,
  broad: 0.4,
  fine: 0.8,
  prior: -4.4,
  range: [-2.2, 3] as [number, number],
  adapt: 0.92,
  most: 6,
  boost: 1,
};
