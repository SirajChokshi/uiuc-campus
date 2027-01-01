import { pace, type Steps } from '../../../dooranim/steps.ts';
import type { Source } from './islands.ts';

const S = 19;
export const RAYS = 72;
const TURN = 2 * Math.PI;
const EPS = 1e-7;

const exact = (u: number, w: number) => Math.min(RAYS - 1, Math.floor((Math.atan2(w, u) / TURN + 0.5) * RAYS));

const CELLS = 4096, QUARTER = CELLS / 4;
let table: Int8Array | null = null;

function dial(u: number, w: number) {
  const a = Math.abs(u), c = Math.abs(w), p = c / (a + c);
  return (w >= 0 ? (u >= 0 ? p : 2 - p) : u < 0 ? 2 + p : 4 - p) * QUARTER;
}
function rayAt(q: number) {
  const s = Math.min(CELLS, Math.max(0, q)) / QUARTER, k = Math.min(3, Math.floor(s)), f = s - k;
  return k === 0 ? exact(1 - f, f) : k === 1 ? exact(-f, 1 - f) : k === 2 ? exact(f - 1, -f) : exact(f, f - 1);
}
function rays() {
  if (table) return table;
  table = new Int8Array(CELLS).fill(-1);
  for (let i = 1; i < CELLS - 1; i++) { const r = rayAt(i - 0.01); if (r === rayAt(i + 1.01)) table[i] = r; }
  return table;
}

function steps(dx: number, dz: number) {
  const l = Math.sqrt(dx * dx + dz * dz) / 0.03;
  if (l > 24.001) return 24;
  let n = Math.ceil(l);
  if (n - l < 1e-9 || n - l > 1 - 1e-9) n = Math.ceil(Math.hypot(dx, dz) / 0.03);
  return n > 24 ? 24 : n < 1 ? 1 : n;
}

function trace({ b, I }: Source, tris: number[], from: number, to: number, T: Int8Array, far: Float32Array, at: Float32Array, cx: number, cz: number, rx: number, rz: number) {
  for (let n = from; n < to; n++) {
    const t = tris[n], P0 = I[t] * S, P1 = I[t + 1] * S, P2 = I[t + 2] * S;
    for (let j = 0; j < 3; j++) {
      const A = j === 0 ? P0 : j === 1 ? P1 : P2, B = j === 0 ? P1 : j === 1 ? P2 : P0;
      const ax = b[A], ay = b[A + 1], az = b[A + 2], dx = b[B] - ax, dy = b[B + 1] - ay, dz = b[B + 2] - az, m = steps(dx, dz);
      for (let k = 0; k < m; k++) {
        const f = k / m, x = ax + dx * f, z = az + dz * f, u = (x - cx) / rx, w = (z - cz) / rz;
        const q = dial(u, w);
        let i = q >= 0 && q < CELLS ? T[q | 0] : -1;
        if (i < 0) i = exact(u, w);
        const was = far[i], o = i * 3;
        let r = Math.sqrt(u * u + w * w);
        if (r < was - 0.06 - EPS) continue;
        if (r > was - EPS || r < was - 0.06 + EPS) r = Math.hypot(u, w);
        const y = ay + dy * f;
        if (r > was + 0.06 || (r > was - 0.06 && y > at[o + 1])) { at[o] = x; at[o + 1] = y; at[o + 2] = z; }
        if (r > was) far[i] = r;
      }
    }
  }
}

export function* rimOf(sets: [Source, number[]][], cx: number, cz: number, rx: number, rz: number): Steps<number[]> {
  const far = new Float32Array(RAYS).fill(-1), at = new Float32Array(RAYS * 3), T = rays();
  for (const [M, tris] of sets) for (let n = 0, e; n < tris.length; n = e) { e = Math.min(tris.length, n + pace(800)); trace(M, tris, n, e, T, far, at, cx, cz, rx, rz); yield; }
  const out: number[] = [];
  for (let i = 0; i < RAYS; i++) if (far[i] > 0.3) out.push(at[i * 3], at[i * 3 + 1], at[i * 3 + 2]);
  return out;
}
