import * as THREE from 'three/webgpu';

export const TOP = 0.025;
const DROP = 0.4;
const PITCH = 0.5;
const GRADE = 0.08, CROSS = 0.07, EASE = 0.1;
const CURB = 0.32;
const LIMIT = 0.6;

export interface Foot { x: number; z: number; hx: number; hz: number; k: number; soft: number }

export interface Slab { x: number; z: number; dx: number; dz: number; half: number; z0: number; z1: number }
export type Height = (x: number, z: number) => number;

const toWorld = (f: Slab, a: number, b: number): [number, number] => [f.x + a * f.dx - b * f.dz, f.z + a * f.dz + b * f.dx];
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export class Fit {
  readonly slab: Slab;
  readonly nx: number; readonly nz: number;
  private h: Float32Array; private low: Float32Array;
  readonly y0: number; readonly gx: number; readonly gz: number;

  constructor(slab: Slab, ground: Height, terrain: Height, core: [number, number], curbed = true) {
    this.slab = slab;
    const { half, z0, z1 } = slab;
    const nx = (this.nx = Math.max(2, Math.ceil((half * 2) / PITCH))), nz = (this.nz = Math.max(2, Math.ceil((z1 - z0) / PITCH)));
    const W = nx + 1, sx = (half * 2) / nx, sz = (z1 - z0) / nz, X = (i: number) => -half + i * sx, Z = (j: number) => z0 + j * sz;
    const mid = terrain(slab.x, slab.z);
    const land = new Float32Array(W * (nz + 1)), R = new Float32Array(land.length);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const [wx, wz] = toWorld(slab, X(i), Z(j)), k = j * W + i, t = terrain(wx, wz);
      land[k] = t - mid; R[k] = clamp(ground(wx, wz) - t, -LIMIT, LIMIT);
    }
    this.low = Float32Array.from(R, (r, k) => mid + r + land[k]);
    const H = new Float32Array(R.length), need = R.slice();
    if (curbed) for (let i = 0; i <= nx; i++) for (const d of [0.1, 0.2, CURB]) {
      const [wx, wz] = toWorld(slab, X(i), z0 + d), r = clamp(ground(wx, wz) - terrain(wx, wz), -LIMIT, LIMIT);
      need[i] = Math.max(need[i], r); need[W + i] = Math.max(need[W + i], r);
    }
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      let m = need[j * W + i];
      for (let v = Math.max(0, j - 1); v <= Math.min(nz, j + 1); v++) for (let u = Math.max(0, i - 1); u <= Math.min(nx, i + 1); u++) m = Math.max(m, R[v * W + u] - 0.008);
      H[j * W + i] = m;
    }

    const [ca, cb] = [Math.min(core[0], half), core[1]];
    const G = (a: number, b: number) => ground(...toWorld(slab, a, b)) - mid;
    const quarter = (f: (t: number) => number) => (f(-0.6) + f(0) + f(0.6)) / 3;
    this.gx = clamp(quarter((t) => (G(ca, t * cb) - G(-ca, t * cb)) / (2 * ca)), -GRADE, GRADE);
    this.gz = clamp(quarter((t) => (G(t * ca, cb) - G(t * ca, -cb)) / (2 * cb)), -CROSS, CROSS);
    const tilt = (a: number, b: number) => this.gx * a + this.gz * b;
    const inCore = (a: number, b: number) => Math.abs(a) < ca + sx && Math.abs(b) < cb + sz;
    let top = -Infinity;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) if (inCore(X(i), Z(j))) top = Math.max(top, land[j * W + i] + need[j * W + i] - tilt(X(i), Z(j)));
    this.y0 = top + mid;
    const fixed = new Uint8Array(R.length);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) if (inCore(X(i), Z(j))) { const k = j * W + i; fixed[k] = 1; H[k] = need[k] = top + tilt(X(i), Z(j)) - land[k]; }

    const ex = EASE * sx, ez = EASE * sz, ed = EASE * Math.hypot(sx, sz);
    const pull = (k: number, q: number, e: number) => { if (!fixed[k] && H[q] - e > H[k]) H[k] = H[q] - e; };
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const k = j * W + i;
        if (i) pull(k, k - 1, ex);
        if (j) { pull(k, k - W, ez); if (i) pull(k, k - W - 1, ed); if (i < nx) pull(k, k - W + 1, ed); }
      }
      for (let j = nz; j >= 0; j--) for (let i = nx; i >= 0; i--) {
        const k = j * W + i;
        if (i < nx) pull(k, k + 1, ex);
        if (j < nz) { pull(k, k + W, ez); if (i < nx) pull(k, k + W + 1, ed); if (i) pull(k, k + W - 1, ed); }
      }
    }
    for (let pass = 0; pass < 2; pass++) {
      const S = H.slice();
      for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
        const k = j * W + i;
        if (fixed[k]) continue;
        const avg = (S[i ? k - 1 : k] + S[i < nx ? k + 1 : k] + S[j ? k - W : k] + S[j < nz ? k + W : k]) / 4;
        H[k] = Math.max(need[k], (S[k] + avg) / 2);
      }
    }
    this.h = Float32Array.from(H, (r, k) => mid + r + land[k]);
  }

  private sample(A: Float32Array, a: number, b: number) {
    const { half, z0, z1 } = this.slab, W = this.nx + 1;
    const u = clamp(((a + half) / (half * 2)) * this.nx, 0, this.nx), v = clamp(((b - z0) / (z1 - z0)) * this.nz, 0, this.nz);
    const i = Math.min(this.nx - 1, u | 0), j = Math.min(this.nz - 1, v | 0), s = u - i, t = v - j, k = j * W + i;
    return s >= t ? A[k] + (A[k + 1] - A[k]) * s + (A[k + W + 1] - A[k + 1]) * t : A[k] + (A[k + W] - A[k]) * t + (A[k + W + 1] - A[k + W]) * s;
  }
  at(a: number, b: number) { return this.sample(this.h, a, b) + TOP; }
  under(a: number, b: number) { return this.sample(this.low, a, b); }
  seat(a: number, b: number) { return this.y0 + this.gx * a + this.gz * b + TOP; }
  over(x: number, z: number) {
    const f = this.slab, a = (x - f.x) * f.dx + (z - f.z) * f.dz, b = (z - f.z) * f.dx - (x - f.x) * f.dz;
    return Math.abs(a) < f.half && b > f.z0 && b < f.z1 ? this.at(a, b) : undefined;
  }
}

export class Pads {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private slab: number[] = []; private idx: number[] = [];
  private fit!: Fit; private seed = 0;
  get empty() { return !this.idx.length; }

  private v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, a: number, b: number, ao: number, tac: number) {
    const { x: ox, z: oz, dx: c, dz: s } = this.fit.slab;
    this.pos.push(ox + x * c - z * s, y, oz + x * s + z * c);
    this.nor.push(nx * c - nz * s, ny, nx * s + nz * c);
    this.uv.push(u + this.seed * 31, w + this.seed * 17); this.slab.push(a, b, ao, tac);
  }
  private cell(i: number, j: number, k: number, l: number) {
    const P = this.pos, N = this.nor, g = (m: number) => [P[m * 3], P[m * 3 + 1], P[m * 3 + 2]], A = g(i), B = g(j), C = g(k);
    const e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const d = (e[1] * f[2] - e[2] * f[1]) * N[i * 3] + (e[2] * f[0] - e[0] * f[2]) * N[i * 3 + 1] + (e[0] * f[1] - e[1] * f[0]) * N[i * 3 + 2];
    if (d > 0) this.idx.push(i, j, k, i, k, l); else this.idx.push(i, k, j, i, l, k);
  }

  private normal(x: number, z: number): [number, number, number] {
    const d = 0.25, gx = (this.fit.at(x + d, z) - this.fit.at(x - d, z)) / (2 * d), gz = (this.fit.at(x, z + d) - this.fit.at(x, z - d)) / (2 * d), l = Math.hypot(gx, 1, gz);
    return [-gx / l, 1 / l, -gz / l];
  }

  private plate(sub: number, e: number, joint: [number, number], feet: Foot[]) {
    const F = this.fit, { half, z0, z1 } = F.slab, x0 = -half, x1 = half, nx = F.nx * sub, nz = F.nz * sub;
    const [jw, jd] = joint, o = 100 + Math.floor(this.seed * 40), base = this.pos.length / 3;
    const line = (i: number, n: number, a: number, b: number) => (i === 0 ? a + e : i === n ? b - e : a + ((b - a) * i) / n);
    const xs = Array.from({ length: nx + 1 }, (_, i) => line(i, nx, x0, x1)), zs = Array.from({ length: nz + 1 }, (_, j) => line(j, nz, z0, z1));
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = xs[i], z = zs[j];
      let ao = 1;
      for (const f of feet) { const d = Math.hypot(Math.max(0, Math.abs(x - f.x) - f.hx), Math.max(0, Math.abs(z - f.z) - f.hz)); if (d < f.soft) { const t = 1 - d / f.soft; ao *= 1 - f.k * t * t; } }
      this.v(x, F.at(x, z), z, ...this.normal(x, z), x, z, ((x - x0) / (x1 - x0)) * jw + o, ((z - z0) / (z1 - z0)) * jd + o, ao, 0);
      if (i && j) { const q = base + j * (nx + 1) + i; this.cell(q - nx - 2, q - nx - 1, q, q - 1); }
    }
    const rx = xs.slice().reverse(), rz = zs.slice().reverse();
    this.skirt(xs.map((x) => [x, z0]), 0, -1, 0, null, e); this.skirt(zs.map((z) => [x1, z]), 1, 0, 0, null, e);
    this.skirt(rx.map((x) => [x, z1]), 0, 1, 0, null, e); this.skirt(rz.map((z) => [-half, z]), -1, 0, 0, null, e);
  }

  private skirt(run: [number, number][], mx: number, mz: number, lift: number, depth: number | null, e: number) {
    const F = this.fit, last = run.length - 1, [pa, qa] = run[0], len = Math.hypot(run[last][0] - pa, run[last][1] - qa), tx = (run[last][0] - pa) / len, tz = (run[last][1] - qa) / len;
    const band = (inset: number, d0: number, n0: number, a0: number, n1: number, a1: number, bevel: boolean) => run.forEach(([x, z], s) => {
      const ext = s === 0 ? -e : s === last ? e : 0, u = Math.hypot(x - pa, z - qa), ox = x + tx * ext, oz = z + tz * ext;
      const row = (X: number, Z: number, y: number, ny: number, ao: number) => { const k = Math.sqrt(1 - ny * ny); this.v(X, y, Z, mx * k, ny, mz * k, u, -y, 100.5, 100.5, ao, depth ? 2 : 0.5); };
      const i = this.pos.length / 3, top = F.at(ox, oz) + lift;
      if (bevel) { row(x - mx * inset, z - mz * inset, F.at(x - mx * inset, z - mz * inset) + lift - d0, n0, a0); row(ox, oz, top - e, n1, a1); }
      else { row(ox, oz, top - d0, n0, a0); row(ox, oz, depth === null ? Math.min(top, F.under(ox, oz) + TOP) - DROP : top - depth, n1, a1); }
      if (s) this.cell(i - 2, i, i + 1, i - 1);
    });
    if (e) band(e, 0, 0.9, 1, 0.2, 0.95, true);
    band(0, e, 0, 0.9, 0, 0.45, false);
  }

  private skin(x0: number, x1: number, z0: number, z1: number, lift: number) {
    const F = this.fit, { half } = F.slab, cx = (half * 2) / F.nx, cz = (F.slab.z1 - F.slab.z0) / F.nz;
    type P2 = [number, number];
    const clip = (poly: P2[], ax: 0 | 1, at: number, s: number) => poly.flatMap((p, i) => {
      const q = poly[(i + 1) % poly.length], a = (p[ax] - at) * s, b = (q[ax] - at) * s, out: P2[] = a >= 0 ? [p] : [];
      if (a * b < 0) { const t = a / (a - b); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); }
      return out;
    });
    const cuts = new Set<number>(), ends = new Set<number>();
    for (let j = 0; j < F.nz; j++) {
      const za = F.slab.z0 + j * cz;
      if (za > z1 || za + cz < z0) continue;
      if (za > z0) ends.add(za);
      for (let i = 0; i < F.nx; i++) {
        const xa = -half + i * cx;
        if (xa > x1 || xa + cx < x0) continue;
        if (xa > x0) cuts.add(xa);
        for (const tri of [[[xa, za], [xa + cx, za], [xa + cx, za + cz]], [[xa, za], [xa, za + cz], [xa + cx, za + cz]]] as P2[][]) {
          let poly = tri;
          for (const [ax, at, s] of [[0, x0, 1], [0, x1, -1], [1, z0, 1], [1, z1, -1]] as [0 | 1, number, number][]) poly = clip(poly, ax, at, s);
          if (poly.length < 3) continue;
          const v = this.pos.length / 3;
          for (const [x, z] of poly) this.v(x, F.at(x, z) + lift, z, ...this.normal(x, z), x, z, x - x0, z - z0, 1, 1);
          const up = tri[1][1] === za;
          for (let k = 1; k < poly.length - 1; k++) if (up) this.idx.push(v, v + k + 1, v + k); else this.idx.push(v, v + k, v + k + 1);
        }
      }
    }
    const xs = [x0, ...cuts, x1], zs = [z0, ...ends, z1];
    this.skirt(xs.map((x) => [x, z0]), 0, -1, lift, 0.015, 0); this.skirt(xs.slice().reverse().map((x) => [x, z1]), 0, 1, lift, 0.015, 0);
    this.skirt(zs.map((z) => [x1, z]), 1, 0, lift, 0.015, 0); this.skirt(zs.slice().reverse().map((z) => [x0, z]), -1, 0, lift, 0.015, 0);
  }

  add(fit: Fit, feet: Foot[], fine: boolean, seed: number, strip = 0) {
    this.fit = fit; this.seed = seed;
    const { half, z0, z1 } = fit.slab;
    const joint: [number, number] = [Math.max(1, Math.round((half * 2) / 1.5)), Math.max(1, Math.round((z1 - z0) / 1.5))];
    this.plate(fine ? 2 : 1, fine ? 0.012 : 0, joint, fine ? feet : []);
    if (strip) { const n = Math.max(1, Math.min(Math.round(strip / 0.6), Math.floor(half / 0.3))); this.skin(-n * 0.3, n * 0.3, z0 + 0.06, z0 + 0.66, 0.007); }
  }

  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('slab', new THREE.Float32BufferAttribute(this.slab, 4));
    g.setIndex(this.idx); g.computeBoundingSphere();
    return g;
  }
}
