
import { deflateSync, inflateSync } from 'three/examples/jsm/libs/fflate.module.js';

export interface RoofSurface { x0: number; z0: number; step: number; w: number; h: number; y: Float32Array }

export type PackedRoof = [x0: number, z0: number, step: number, w: number, h: number, low: number, data: string];

const UNIT = 0.1, STRAY = 0.15;
const NONE = -1;

function expect(V: Int32Array, w: number, k: number) {
  const i = k % w;
  if (k < w) return i ? V[k - 1] : NONE;
  const up = V[k - w];
  if (!i) return up;
  const left = V[k - 1], back = V[k - w - 1];
  if (left === NONE || up === NONE || back === NONE) return back === up ? left : back === left ? up : left;
  return Math.max(Math.min(left, up), Math.min(Math.max(left, up), left + up - back));
}

const zig = (d: number) => (d > 0 ? 2 * d : 1 - 2 * d), zag = (c: number) => (c & 1 ? (1 - c) / 2 : c / 2);

export function packRoof(S: Pick<RoofSurface, 'x0' | 'z0' | 'step' | 'w' | 'h'> & { y: ArrayLike<number> }): PackedRoof | null {
  let low = Infinity;
  for (let k = 0; k < S.w * S.h; k++) if (S.y[k] > -Infinity && S.y[k] < low) low = S.y[k];
  if (low === Infinity) return null;
  low = Math.floor(low * 10) / 10;
  const V = new Int32Array(S.w * S.h), out: number[] = [];
  for (let k = 0; k < V.length; k++) {
    const p = expect(V, S.w, k), t = (S.y[k] - low) / UNIT;
    let c = 0;
    V[k] = p;
    if (!(S.y[k] > -Infinity)) { if (p !== NONE) { V[k] = NONE; c = 1; } }
    else if (p === NONE || Math.abs(p - t) * UNIT > STRAY) { V[k] = Math.round(t); c = p === NONE ? V[k] + 2 : zig(V[k] - p); }
    while (c >= 128) { out.push((c % 128) + 128); c = Math.floor(c / 128); }
    out.push(c);
  }
  const z = deflateSync(Uint8Array.from(out), { level: 9 });
  let bin = '';
  for (let i = 0; i < z.length; i++) bin += String.fromCharCode(z[i]);
  return [S.x0, S.z0, S.step, S.w, S.h, low, btoa(bin)];
}

export function unpackRoof([x0, z0, step, w, h, low, data]: PackedRoof): RoofSurface {
  const bin = atob(data), z = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) z[i] = bin.charCodeAt(i);
  const src = inflateSync(z), V = new Int32Array(w * h), y = new Float32Array(w * h);
  let at = 0;
  for (let k = 0; k < V.length; k++) {
    let c = 0, m = 1, b: number;
    do { b = src[at++]; c += (b & 127) * m; m *= 128; } while (b >= 128);
    const p = expect(V, w, k);
    V[k] = c === 0 ? p : c === 1 ? NONE : p === NONE ? c - 2 : p + zag(c);
    y[k] = V[k] === NONE ? NaN : low + V[k] * UNIT;
  }
  return { x0, z0, step, w, h, y };
}

export function roofOn(S: RoofSurface, x: number, z: number): number | null {
  const u = (x - S.x0) / S.step - 0.5, v = (z - S.z0) / S.step - 0.5, { w, h, y } = S;
  const ci = Math.floor(u + 0.5), cj = Math.floor(v + 0.5);
  if (ci < 0 || cj < 0 || ci >= w || cj >= h) return null;
  const near = y[cj * w + ci];
  if (near !== near) return null;
  const i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i + 1 >= w || j + 1 >= h) return near;
  const k = j * w + i, a = y[k], b = y[k + 1], c = y[k + w], d = y[k + w + 1];
  if (!(Math.max(a, b, c, d) - Math.min(a, b, c, d) <= 1.5 * S.step)) return near;
  const s = u - i, t = v - j;
  return (a + (b - a) * s) * (1 - t) + (c + (d - c) * s) * t;
}
