
import { albedo } from '../fixes/brick-albedo.ts';
import { JOINT, hash, joints, profileNormals } from '../realism/brickwork-kit.ts';
import { shade, type Edge, type MeshBuf, type Surf } from './_api.ts';

export { hash };
export const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
export const ease = (a: number, b: number, v: number) => { const t = sat((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export function drift(x: number, y: number, seed = 0) {
  const i = Math.floor(x), j = Math.floor(y);
  let u = x - i, v = y - j;
  u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v);
  const a = hash(i, j, seed), b = hash(i + 1, j, seed), c = hash(i, j + 1, seed), d = hash(i + 1, j + 1, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

const light = (c: number) => 0.2126 * ((c >> 16) / 255) ** 2.2 + 0.7152 * (((c >> 8) & 255) / 255) ** 2.2 + 0.0722 * ((c & 255) / 255) ** 2.2;
const LOW = 0.4, STEP = 0.02, N = 40;
const tables = new Map<number, Int32Array>();

export function toned(f: Surf, k: number) {
  const key = f.c * 256 + f.s;
  let t = tables.get(key);
  if (!t) {
    t = new Int32Array(N + 1);
    const base = light(albedo(f.c, f.s)) || 1, M = 90, got = new Float32Array(M), tint = new Int32Array(M);
    const top = Math.max(f.c >> 16, (f.c >> 8) & 255, f.c & 255) / 255;
    for (let i = 0; i < M; i++) { tint[i] = shade(f.c, Math.min(0.3 + i * 0.012, Math.max(1, 1 / top))); got[i] = light(albedo(tint[i], f.s)) / base; }
    for (let i = 0; i <= N; i++) {
      const want = LOW + i * STEP;
      let best = 9;
      for (let j = 0; j < M; j++) { const d = Math.abs(got[j] - want); if (d < best) { best = d; t[i] = tint[j]; } }
    }
    t[Math.round((1 - LOW) / STEP)] = f.c;
    tables.set(key, t);
  }
  return t[Math.max(0, Math.min(N, Math.round((k - LOW) / STEP)))];
}

export function bind(m: MeshBuf, v0: number, i0: number) {
  const z = m.nv - 1;
  if (z - v0 < 4 || m.ni - i0 < 6) return;
  const I = m.idx, a = I[i0] === v0 ? I[i0 + 1] : I[i0];
  if (a === z) return;
  const f = m.f, c = m.c;
  for (let i = 0; i < 10; i++) { const t = f[a * 10 + i]; f[a * 10 + i] = f[z * 10 + i]; f[z * 10 + i] = t; }
  for (let i = 0; i < 4; i++) { const t = c[a * 4 + i]; c[a * 4 + i] = c[z * 4 + i]; c[z * 4 + i] = t; }
  for (let i = i0; i < m.ni; i++) { if (I[i] === a) I[i] = z; else if (I[i] === z) I[i] = a; }
}

export const runs = (s: number, seed = 0) => sat(1.8 * (0.55 * drift(s * 3.7, 0.3, seed) + 0.45 * drift(s * 1.1, 5.1, seed + 1)) ** 1.8);

export type Knot = [o: number, y: number, k: number, soil?: number];

export function course(m: MeshBuf, e: Edge, f: Surf, K: Knot[], n: number, x: (t: number, o: number) => number, joint = 0, seed = 0, Y = 0, fine = 0) {
  const P = K.map(([o, y]): [number, number] => [o, y]), N2 = profileNormals(P);
  m.paint(f, joint ? joints(JOINT.stone, joint) : 0);
  const wet = new Float32Array(n + 1), mid = K[K.length >> 1][0];
  for (let j = 0; j <= n; j++) wet[j] = n > 1 ? 0.45 + 1.1 * drift(x(j / n, mid) * 0.9, 1.7, seed) : 1;
  const row = (i: number, [no, ny]: [number, number], v: number) => {
    const [o, y, k, soil = 0] = K[i], r0 = m.nv;
    for (let j = 0; j <= n; j++) {
      const s = x(j / n, o), g = soil * wet[j], l = 1 - 0.25 * sat(g);
      m.col = toned(f, k * (1 - 0.5 * g));
      m.v(e.a[0] + e.tx * s + e.nx * o, y + Y, e.a[1] + e.tz * s + e.nz * o, e.nx * no * l, ny * l, e.nz * no * l, s, v);
    }
    return r0;
  };
  let tall = -1;
  if (fine) for (let i = 0; i + 1 < K.length; i++) if (Math.abs(K[i + 1][0] - K[i][0]) < 1e-4 && (tall < 0 || K[i + 1][1] - K[i][1] > K[tall + 1][1] - K[tall][1])) tall = i;
  let run = 0, prev = -1;
  for (let i = 0; i + 1 < K.length; i++) {
    const len = Math.hypot(K[i + 1][0] - K[i][0], K[i + 1][1] - K[i][1]);
    if (len < 1e-5) continue;
    if (i === tall) {
      const [o, y0, k] = K[i], r0 = m.nv;
      for (let j = 0; j <= fine; j++) {
        const s = x(j / fine, o), h = hash(j, seed, 7), wet = j % 2 ? (h < 0.3 ? 0.15 : 0.4 + 0.7 * h * (0.4 + 0.8 * drift(s * 0.8, 3.1, seed))) : 0.12 * h;
        const drop = len * (0.25 + 0.7 * hash(j >> 1, seed, 8));
        for (let q = 0; q < 3; q++) {
          const v = q === 0 ? 0 : q === 1 ? len - drop : len, g = q === 2 ? sat(wet) : 0, l = 1 - 0.2 * g;
          m.col = toned(f, k * (1 - 0.08 * (q / 2)) * (1 - 0.3 * g));
          m.v(e.a[0] + e.tx * s + e.nx * o, y0 + v + Y, e.a[1] + e.tz * s + e.nz * o, e.nx * l, 0, e.nz * l, s, run + v);
          if (j && q) { const c = r0 + j * 3 + q; m.q(c - 4, c - 1, c, c - 3); }
        }
      }
      run += len; prev = -1;
      continue;
    }
    const [na, nb] = N2[i], lo = prev >= 0 ? prev : row(i, na, run);
    run += len;
    const hi = row(i + 1, nb, run);
    for (let j = 0; j < n; j++) m.q(lo + j, lo + j + 1, hi + j + 1, hi + j);
    const next = N2[i + 1]?.[0];
    prev = next && Math.abs(next[0] - nb[0]) + Math.abs(next[1] - nb[1]) < 1e-6 ? hi : -1;
  }
  m.paint(f);
}
