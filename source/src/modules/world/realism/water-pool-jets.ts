
import { clamp, rng } from '../util.ts';

export const G = 9.8;
export const STRIDE = 20;
export const STREAM = 0, CLUMP = 1, MIST = 2, FOAM = 3, SPLASH = 4;
export const SEGMENTS = 6;

type V3 = [number, number, number];
type R = () => number;

export interface Arc { at: V3; v: V3; T: number }

export function arc(a: V3, b: V3, rise: number): Arc {
  const up = Math.max(rise, b[1] - a[1], 0.002), vy = Math.sqrt(2 * G * up);
  const T = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * G * (b[1] - a[1])))) / G;
  return { at: a, v: [(b[0] - a[0]) / T, vy, (b[2] - a[2]) / T], T };
}
export const along = (q: Arc, t: number): V3 => [q.at[0] + q.v[0] * t, q.at[1] + q.v[1] * t - 0.5 * G * t * t, q.at[2] + q.v[2] * t];

interface Look {
  w0: number; w1: number;
  alpha: number;
  froth: number;
  clumps?: number; stray?: number;
}

export class Pieces {
  out: number[] = [];
  R: R;
  k: number;
  sway: number;
  far: boolean;
  constructor(seed: number, k = 1, sway = 1, far = false) { this.R = rng(seed); this.k = far ? k * 0.4 : k; this.sway = sway; this.far = far; }
  get count() { return this.out.length / STRIDE; }
  n(full: number) { return Math.max(1, Math.round(full * this.k)); }
  r(a: number, b: number) { return a + (b - a) * this.R(); }

  private put(kind: number, at: V3, T: number, v: V3, phase: number, w0: number, w1: number, alpha: number, a: number, b: number, froth: number, floor: number) {
    this.out.push(at[0], at[1], at[2], T, v[0], v[1], v[2], phase, w0, w1, alpha, kind, this.R(), a, b, froth, 0, 0, floor, this.sway);
  }

  stream(q: Arc, L: Look) {
    const floor = along(q, q.T)[1], seed = this.R();
    const cuts = q.v[1] < 1 ? 1 : 2;
    const full = this.far ? 1.5 : 1;
    for (let i = 0; i < cuts; i++) {
      this.put(STREAM, q.at, q.T, q.v, 0, L.w0 * full, L.w1 * full, L.alpha * full, (q.T * i) / cuts, (q.T * (i + 1)) / cuts, L.froth, floor);
      this.out[this.out.length - STRIDE + 12] = seed;
    }
    const n = L.clumps && !this.far ? this.n(L.clumps) : 0, s = L.stray ?? 0.2;
    for (let i = 0; i < n; i++) {
      const j = () => (this.R() + this.R() - 1) * s;
      const v: V3 = [q.v[0] + j(), q.v[1] + j() * 0.6, q.v[2] + j()];
      const drop = q.at[1] - floor, T = (v[1] + Math.sqrt(Math.max(0.01, v[1] * v[1] + 2 * G * drop))) / G;
      const size = this.r(0.45, 1);
      this.put(CLUMP, q.at, T, v, (i + this.R()) / n, Math.max(L.w0, L.w1 * 0.4) * size, L.w1 * size * 0.7, L.alpha * this.r(1, 1.6), clamp(T * 0.16, 0.06, 0.28), 0, L.froth, floor);
    }
  }
  mist(at: V3, drift: V3, life: number, r0: number, r1: number, alpha: number, floor: number) {
    if (this.far) return;
    this.put(MIST, at, life, drift, this.R(), r0, r1, alpha, 0, 0, 1, floor);
  }
  foam(at: V3, r: number, alpha: number) {
    this.put(FOAM, [at[0], at[1] + 0.012, at[2]], 1, [0, 0, 0], this.R(), r, r, alpha, 0, 0, 1, at[1]);
  }
  splash(at: V3, r: number, h: number, alpha: number) {
    if (this.far) return;
    this.put(SPLASH, at, this.r(0.35, 0.6), [0, 0, 0], this.R(), r, h, alpha, 0, 0, 1, at[1]);
  }
}

const ring = (r: number, y: number, a: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];
const TAU = Math.PI * 2;

function geyser(P: Pieces, x: number, y: number, z: number, h: number, w: number, strands: number, clumps: number) {
  const n = P.n(strands);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + P.r(0, 0.8), core = i % 3 === 0, out = w * (core ? P.r(0.1, 0.5) : P.r(0.6, 1.1));
    const q = arc([x, y, z], [x + Math.cos(a) * out, y, z + Math.sin(a) * out], h * (core ? P.r(0.85, 1.05) : P.r(0.5, 0.9)));
    P.stream(q, { w0: w * 0.4, w1: w * (core ? 0.95 : 0.75), alpha: core ? 0.75 : 0.5, froth: 1, clumps, stray: 0.1 + h * 0.06 });
  }
}

function crown(P: Pieces, at: V3, floor: number, reach: [number, number], rise: [number, number], count: number, L: Look) {
  const n = P.n(count), a0 = P.R() * TAU;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + P.r(-0.3, 0.3)) / n) * TAU, d = P.r(...reach);
    P.stream(arc(at, [at[0] + Math.cos(a) * d, floor, at[2] + Math.sin(a) * d], P.r(...rise)), L);
  }
}

export interface Fountain {
  r: number; h: number;
  sway: number;
  build(P: Pieces): void;
}

export const FOUNTAINS: Record<string, Fountain> = {
  prop_gis_fountain_pond_jet: {
    r: 4.5, h: 5, sway: 1,
    build(P) {
      const at: V3 = [-0.03, 0.25, 0];
      crown(P, at, 0, [2.2, 3.1], [2.8, 3.7], 18, { w0: 0.07, w1: 0.26, alpha: 0.55, froth: 0.8, clumps: 6, stray: 0.35 });
      crown(P, at, 0, [0.5, 1.6], [3.5, 4.4], 10, { w0: 0.1, w1: 0.3, alpha: 0.55, froth: 1, clumps: 6, stray: 0.35 });
      crown(P, at, 0, [1.5, 2.2], [2.2, 2.9], 6, { w0: 0.06, w1: 0.22, alpha: 0.4, froth: 0.8, clumps: 4, stray: 0.35 });
      for (let i = 0, n = P.n(8); i < n; i++) {
        const a = (i / n) * TAU;
        P.mist(ring(P.r(1.0, 2.4), P.r(0.4, 1.6), a), ring(0.35, 0.25, a), P.r(2.5, 4), 0.8, 1.6, 0.12, 0);
      }
      for (let i = 0, n = P.n(18); i < n; i++) P.splash(ring(P.r(0.8, 3.0), 0, P.R() * TAU), P.r(0.35, 0.55), P.r(0.25, 0.45), 0.4);
    },
  },
  prop_art_alumni_center_fountain: {
    r: 7, h: 8, sway: 0.8,
    build(P) {
      const y = 0.55;
      geyser(P, 0, y, 0, 6.5, 0.45, 8, 6);
      for (let i = 0; i < 8; i++) { const [x, , z] = ring(1.9, 0, (i / 8) * TAU + 0.3); geyser(P, x, y, z, i % 2 ? P.r(4.2, 4.8) : P.r(5.2, 5.8), 0.34, 5, 5); }
      for (let i = 0; i < 16; i++) {
        const [x, , z] = ring(4.3, 0, (i / 16) * TAU);
        geyser(P, x, y, z, P.r(0.9, 1.4), 0.2, 3, 2);
        P.foam([x, y, z], 0.5, 0.45);
      }
      P.foam([0, y, 0], 3.8, 0.4);
      for (let i = 0, n = P.n(10); i < n; i++) {
        const a = (i / n) * TAU;
        P.mist(ring(P.r(1.5, 3), y + P.r(0.4, 2.2), a), ring(0.4, 0.3, a), P.r(2.5, 4), 0.9, 1.8, 0.12, y);
      }
    },
  },
};

const ORDER = [2, 3, 1, 0, 4];

export interface Stand { x: number; y: number; z: number; c: number; s: number; sx: number; sy: number; sz?: number }

export function piecesAt(id: string, o: Stand, k: number, far = false): Float32Array | null {
  const F = FOUNTAINS[id];
  if (!F) return null;
  const P = new Pieces(Math.floor(o.x * 7 + o.z * 13), k, F.sway, far);
  F.build(P);
  const src = P.out, n = P.count, idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => ORDER[src[a * STRIDE + 11]] - ORDER[src[b * STRIDE + 11]]);
  const out = new Float32Array(src.length), kx = o.sx, ky = o.sy, kz = o.sz ?? o.sx, kw = (kx + ky) / 2;
  const kt = Math.sqrt(ky);
  idx.forEach((i, j) => {
    const a = i * STRIDE, b = j * STRIDE;
    for (let m = 0; m < STRIDE; m++) out[b + m] = src[a + m];
    const kind = src[a + 11], x = src[a] * kx, z = src[a + 2] * kz;
    out[b] = o.x + x * o.c + z * o.s; out[b + 1] = o.y + src[a + 1] * ky; out[b + 2] = o.z - x * o.s + z * o.c;
    const flies = kind === STREAM || kind === CLUMP, tv = flies ? kt : 1;
    const vx = (src[a + 4] * kx) / tv, vz = (src[a + 6] * kz) / tv;
    out[b + 4] = vx * o.c + vz * o.s; out[b + 5] = (src[a + 5] * ky) / tv; out[b + 6] = -vx * o.s + vz * o.c;
    if (flies) { out[b + 3] *= kt; out[b + 13] *= kt; out[b + 14] *= kt; }
    out[b + 8] *= kw; out[b + 9] *= kind === SPLASH ? ky : kw;
    out[b + 16] = o.x; out[b + 17] = o.z; out[b + 18] = o.y + src[a + 18] * ky;
  });
  return out;
}
