import { carry, contrast, facing, inside, soften, stepsOf } from './spill.ts';
import type { Voxels } from './voxels.ts';

export const AXES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const RAYS = 64;
const SKY = -1;
const NEAR = 9;
const SPILL = 8, GLOW = 5;

const D = new Float32Array(RAYS * 3);
for (let r = 0; r < RAYS; r++) {
  const y = 1 - (2 * (r + 0.5)) / RAYS, q = Math.sqrt(1 - y * y), a = r * 2.399963;
  D.set([Math.cos(a) * q, y, Math.sin(a) * q], r * 3);
}
const W = new Float32Array(6 * RAYS);
for (let f = 0; f < 6; f++) {
  let sum = 0;
  for (let r = 0; r < RAYS; r++) sum += (W[f * RAYS + r] = Math.max(0, AXES[f][0] * D[r * 3] + AXES[f][1] * D[r * 3 + 1] + AXES[f][2] * D[r * 3 + 2]));
  for (let r = 0; r < RAYS; r++) W[f * RAYS + r] /= sum;
}

const FACES = new Uint8Array(RAYS * 3);
for (let r = 0; r < RAYS; r++) for (let m = 0; m < 3; m++) FACES[r * 3 + m] = m * 2 + (D[r * 3 + m] > 0 ? 0 : 1);

const DAY = new Float32Array(RAYS), FULL = new Float32Array(6);
for (let r = 0; r < RAYS; r++) DAY[r] = Math.min(1, Math.max(0.15, 0.6 + D[r * 3 + 1] * 2.5));
for (let f = 0; f < 6; f++) for (let r = 0; r < RAYS; r++) FULL[f] += W[f * RAYS + r] * DAY[r] * (D[r * 3 + 1] < -0.3 ? 0.5 : 1);

export interface Around { x0: number; z0: number; cell: number; n: number; top: Float32Array; ground: Float32Array }

export interface Palette { rgb: Float32Array; ground: number; wall: number }

export interface Gathered {
  sun: Float32Array;
  sky: Float32Array;
  glow: Float32Array;
}

export class Field {
  readonly nx: number; readonly ny: number; readonly nz: number; readonly n: number;
  readonly x0: number; readonly y0: number; readonly z0: number; readonly cell: number;
  readonly open: Float32Array;
  readonly live: Uint8Array;
  spill: Float32Array = new Float32Array(0); shape: Float32Array = new Float32Array(0); toward: Float32Array = new Float32Array(0);
  private links: Uint8Array = new Uint8Array(0);
  private V: Voxels; private out: Around; private pal: Palette;
  private list: Int32Array = new Int32Array(0);
  private hits: Int32Array = new Int32Array(0);
  private reach: Uint8Array = new Uint8Array(0);
  private keys = new Map<number, number>();
  private P: number[] = []; private F: number[] = []; private C: number[] = []; private Q: number[] = []; private T: number[] = [];
  private count = 0;
  private pos = new Float32Array(0); private col = new Float32Array(0); private facing = new Uint8Array(0); private near = new Int32Array(0);
  private seen = new Float32Array(0);

  constructor(V: Voxels, out: Around, pal: Palette, min: number[], dims: number[], cell: number) {
    this.V = V; this.out = out; this.pal = pal; this.cell = cell;
    [this.x0, this.y0, this.z0] = min; [this.nx, this.ny, this.nz] = dims;
    this.n = this.nx * this.ny * this.nz;
    this.open = new Float32Array(this.n * 6); this.live = new Uint8Array(this.n);
  }

  private column(x: number, z: number) {
    const o = this.out, i = Math.floor((x - o.x0) / o.cell), k = Math.floor((z - o.z0) / o.cell);
    return i < 0 || k < 0 || i >= o.n || k >= o.n ? -1 : k * o.n + i;
  }

  private beyond(x: number, y: number, z: number, dx: number, dy: number, dz: number) {
    const o = this.out, st = o.cell * 0.8;
    for (let t = st * 0.5; t < 80; t += st * (1 + t / 30)) {
      const c = this.column(x + dx * t, z + dz * t);
      if (c < 0) return -1;
      const h = y + dy * t;
      if (h < o.top[c]) { this.V.dist = t; return c; }
      if (dy > 0 && h > this.ceiling) return -1;
    }
    return -1;
  }
  private ceiling = 0;

  private patch(key: number, x: number, y: number, z: number, f: number, mat: number, q: number, t: number) {
    let p = this.keys.get(key);
    if (p !== undefined && t < this.T[p]) { this.T[p] = t; this.Q[p] = q; this.P[p * 3] = x; this.P[p * 3 + 1] = y; this.P[p * 3 + 2] = z; }
    if (p === undefined) {
      this.T.push(t);
      p = this.count++; this.keys.set(key, p);
      this.P.push(x, y, z); this.F.push(f); this.Q.push(q);
      this.C.push(this.pal.rgb[mat * 3], this.pal.rgb[mat * 3 + 1], this.pal.rgb[mat * 3 + 2]);
    }
    return p;
  }

  *trace() {
    const V = this.V, { nx, ny, nz, cell } = this;
    for (const h of this.out.top) if (h > this.ceiling) this.ceiling = h;
    const want = new Uint8Array(this.n), layer = V.nx * V.nz;
    for (let c = 0; c < V.solid.length; c++) {
      if ((c & 65535) === 65535) yield;
      if (!V.solid[c]) continue;
      const i = c % V.nx, k = Math.floor(c / V.nx) % V.nz, j = Math.floor(c / layer);
      if (j + 1 < V.ny && V.solid[c + layer] && i > 0 && i < V.nx - 1 && k > 0 && k < V.nz - 1 && V.solid[c - 1] && V.solid[c + 1] && V.solid[c - V.nx] && V.solid[c + V.nx]) continue;
      const a = Math.floor((V.x0 + (i + 0.5) * V.size - this.x0) / cell), b = Math.floor((V.y0 + (j + 0.5) * V.size - this.y0) / cell), d = Math.floor((V.z0 + (k + 0.5) * V.size - this.z0) / cell);
      if (a < 0 || b < 0 || d < 0 || a >= nx || b >= ny || d >= nz) continue;
      const q = (b * nz + d) * nx + a;
      if (want[q] === 2) continue;
      want[q] = 2;
      if (a > 0) want[q - 1] ||= 1; if (a < nx - 1) want[q + 1] ||= 1;
      if (d > 0) want[q - nx] ||= 1; if (d < nz - 1) want[q + nx] ||= 1;
      if (b > 0) want[q - nx * nz] ||= 1; if (b < ny - 1) want[q + nx * nz] ||= 1;
    }
    const air = new Uint8Array(V.solid.length), stack = new Int32Array(V.solid.length);
    let sp = 0, done = 0;
    const seed = (c: number) => { if (!V.solid[c] && !air[c]) { air[c] = 1; stack[sp++] = c; } };
    for (let q = 0; q < layer; q++) seed((V.ny - 1) * layer + q);
    for (let j = 0; j < V.ny; j++) {
      for (let i = 0; i < V.nx; i++) { seed(j * layer + i); seed(j * layer + layer - V.nx + i); }
      for (let k = 0; k < V.nz; k++) { seed(j * layer + k * V.nx); seed(j * layer + k * V.nx + V.nx - 1); }
    }
    while (sp > 0) {
      const c = stack[--sp], i = c % V.nx, k = ((c / V.nx) | 0) % V.nz;
      if (i > 0) seed(c - 1); if (i < V.nx - 1) seed(c + 1);
      if (k > 0) seed(c - V.nx); if (k < V.nz - 1) seed(c + V.nx);
      if (c >= layer) seed(c - layer); if (c + layer < air.length) seed(c + layer);
      if ((++done & 32767) === 0) yield;
    }
    const list: number[] = [], at: number[] = [];
    const o = cell * 0.35, tries = [[0, 0, 0], [0, o, 0], [o, 0, 0], [-o, 0, 0], [0, 0, o], [0, 0, -o], [0, -o, 0]];
    for (let q = 0; q < this.n; q++) {
      if (!want[q]) continue;
      const x = this.x0 + ((q % nx) + 0.5) * cell, z = this.z0 + ((Math.floor(q / nx) % nz) + 0.5) * cell, y = this.y0 + (Math.floor(q / (nx * nz)) + 0.5) * cell;
      for (const [u, v, w] of tries) {
        const c = V.at(x + u, y + v, z + w);
        if (c >= 0 && air[c]) { this.live[q] = 1; list.push(q); at.push(x + u, y + v, z + w); break; }
      }
    }
    this.list = Int32Array.from(list);
    const L = list.length;
    this.hits = new Int32Array(L * RAYS); this.reach = new Uint8Array(L * RAYS);
    const span = Math.max(1, Math.round(1.2 / V.size)), gx = Math.ceil(V.nx / span), gz = Math.ceil(V.nz / span);
    for (let l = 0; l < L; l++) {
      const x = at[l * 3], y = at[l * 3 + 1], z = at[l * 3 + 2];
      for (let r = 0; r < RAYS; r++) {
        const dx = D[r * 3], dy = D[r * 3 + 1], dz = D[r * 3 + 2];
        let p = SKY, t: number;
        if (V.trace(x, y, z, dx, dy, dz)) {
          t = V.dist;
          const c = V.hit, f = V.face, i = c % V.nx, k = ((c / V.nx) | 0) % V.nz, j = (c / layer) | 0;
          const key = ((Math.floor(j / span) * gz + Math.floor(k / span)) * gx + Math.floor(i / span)) * 6 + f;
          const back = Math.max(0, t - V.size * 0.6);
          p = this.patch(key, x + dx * back, y + dy * back, z + dz * back, f, V.solid[c] - 1, l, t);
        } else {
          const e = V.dist, ex = x + dx * e, ey = y + dy * e, ez = z + dz * e, c = this.beyond(ex, ey, ez, dx, dy, dz);
          t = e + V.dist;
          if (c >= 0) {
            const wall = this.out.top[c] > this.out.ground[c] + 2;
            const f = !wall ? 2 : Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 0) : dz > 0 ? 5 : 4;
            const back = Math.max(0, V.dist - this.out.cell);
            p = this.patch(-1 - c * 6 - f, ex + dx * back, Math.max(ey + dy * back, this.out.ground[c] + 0.3), ez + dz * back, f, wall ? this.pal.wall : this.pal.ground, -1, t);
          }
        }
        this.hits[l * RAYS + r] = p;
        this.reach[l * RAYS + r] = Math.min(255, Math.round(t * 4));
      }
      if ((l & 7) === 7) yield;
    }
    this.keys.clear();
    this.pos = Float32Array.from(this.P); this.col = Float32Array.from(this.C); this.facing = Uint8Array.from(this.F); this.near = Int32Array.from(this.Q);
    this.P = []; this.F = []; this.C = []; this.Q = []; this.T = [];

    const amb = new Float32Array(L);
    for (let l = 0; l < L; l++) {
      const o = this.list[l] * 6;
      for (let r = 0; r < RAYS; r++) {
        const p = this.hits[l * RAYS + r];
        if (p === SKY) amb[l] += W[2 * RAYS + r];
        const t = this.reach[l * RAYS + r] / 4, free = p === SKY ? 1 : this.near[p] < 0 ? 0.8 : 0.5 * Math.min(1, Math.max(0, (t - 10) / 20));
        if (free <= 0) continue;
        for (let m = 0; m < 3; m++) { const f = FACES[r * 3 + m]; this.open[o + f] += (W[f * RAYS + r] * DAY[r] * free) / FULL[f]; }
      }
    }
    this.seen = new Float32Array(this.count);
    for (let p = 0; p < this.count; p++) this.seen[p] = this.near[p] >= 0 ? Math.max(amb[this.near[p]], 0.15) : 0.8;
    yield* this.spread(at);
  }

  private *spread(at: number[]) {
    const { nx, ny, nz, cell, list } = this, st = stepsOf(nx, nz), links = (this.links = new Uint8Array(this.n));
    const of = new Int32Array(this.n).fill(-1), src = new Float32Array(this.n), O = this.open;
    list.forEach((q, l) => { of[q] = l; });
    for (let l = 0; l < list.length; l++) {
      const q = list[l], o = q * 6;
      src[q] = Math.min(1, Math.max((O[o] + O[o + 1] + O[o + 4] + O[o + 5]) / 4, O[o + 2] * 0.7));
      for (let f = 0; f < 6; f += 2) {
        if (!inside(q, f, nx, ny, nz)) continue;
        const m = of[q + st[f]];
        if (m < 0) continue;
        const x = at[l * 3], y = at[l * 3 + 1], z = at[l * 3 + 2], dx = at[m * 3] - x, dy = at[m * 3 + 1] - y, dz = at[m * 3 + 2] - z, d = Math.hypot(dx, dy, dz);
        if (d > 1e-3 && this.V.trace(x, y, z, dx / d, dy / d, dz / d, d)) continue;
        links[q] |= 1 << f; links[q + st[f]] |= 2 << f;
      }
      if ((l & 1023) === 1023) yield;
    }
    const keep = Math.exp(-cell / SPILL);
    const S = soften(yield* carry(src, list, links, nx, nz, keep), list, links, nx, nz);
    this.spill = S; this.toward = facing(S, list, links, nx, nz, 1 - keep);
    this.shape = yield* contrast(S, list, links, nx, nz, (q) => src[q] < 0.3, Math.round((5 / cell) ** 2), 3);
  }

  get probes() { return this.list.length; }
  get patches() { return this.count; }

  private lit(x: number, y: number, z: number, L: ArrayLike<number>) {
    if (this.V.trace(x, y, z, L[0], L[1], L[2])) return false;
    const e = this.V.dist;
    return this.beyond(x + L[0] * e, y + L[1] * e, z + L[2] * e, L[0], L[1], L[2]) < 0;
  }

  *gather(L: ArrayLike<number> | null, into: Gathered) {
    const n = this.count, N = this.list.length, E = new Float32Array(n), S = new Float32Array(n * 3), K = new Float32Array(n * 3);
    for (let p = 0; p < n; p++) {
      const A = AXES[this.facing[p]];
      if (L) {
        const c = A[0] * L[0] + A[1] * L[1] + A[2] * L[2];
        if (c > 0.02 && this.lit(this.pos[p * 3], this.pos[p * 3 + 1], this.pos[p * 3 + 2], L)) E[p] = c / Math.PI;
        if ((p & 255) === 255) yield;
      }
      const up = A[1] > 0 ? 1 : A[1] < 0 ? 0.15 : 0.5;
      for (let ch = 0; ch < 3; ch++) { S[p * 3 + ch] = E[p] * this.col[p * 3 + ch]; K[p * 3 + ch] = this.seen[p] * up * this.col[p * 3 + ch]; }
    }
    const gs = new Float32Array(N * 18), gk = new Float32Array(N * 18);
    for (let pass = 0; pass < 2; pass++) {
      if (pass) {
        for (let p = 0; p < n; p++) {
          const l = this.near[p];
          if (l < 0) continue;
          const o = (l * 6 + this.facing[p]) * 3;
          for (let ch = 0; ch < 3; ch++) { S[p * 3 + ch] += gs[o + ch] * this.col[p * 3 + ch]; K[p * 3 + ch] += gk[o + ch] * this.col[p * 3 + ch]; }
        }
        gs.fill(0); gk.fill(0);
      }
      const H = this.hits, R = this.reach;
      for (let l = 0; l < N; l++) {
        for (let r = 0; r < RAYS; r++) {
          const p = H[l * RAYS + r];
          if (p < 0) continue;
          const t = R[l * RAYS + r] / 4 / NEAR, fall = 1 / (1 + t * t), e = p * 3;
          const s0 = S[e] * fall, s1 = S[e + 1] * fall, s2 = S[e + 2] * fall, k0 = K[e], k1 = K[e + 1], k2 = K[e + 2];
          for (let m = 0; m < 3; m++) {
            const f = FACES[r * 3 + m], w = W[f * RAYS + r], o = (l * 6 + f) * 3;
            gs[o] += s0 * w; gs[o + 1] += s1 * w; gs[o + 2] += s2 * w;
            gk[o] += k0 * w; gk[o + 1] += k1 * w; gk[o + 2] += k2 * w;
          }
        }
        if ((l & 63) === 63) yield;
      }
    }
    for (let l = 0; l < N; l++) {
      into.sun.set(gs.subarray(l * 18, l * 18 + 18), this.list[l] * 18);
      into.sky.set(gk.subarray(l * 18, l * 18 + 18), this.list[l] * 18);
    }
    const src = new Float32Array(this.n);
    for (let l = 0; l < N; l++) {
      let s = 0;
      for (let f = 0; f < 6; f++) s += gs[l * 18 + f * 3 + 1];
      src[this.list[l]] = s / 6;
    }
    into.glow.set(soften(yield* carry(src, this.list, this.links, this.nx, this.nz, Math.exp(-this.cell / GLOW), 2), this.list, this.links, this.nx, this.nz));
  }

  blank(): Gathered { return { sun: new Float32Array(this.n * 18), sky: new Float32Array(this.n * 18), glow: new Float32Array(this.n) }; }
}
