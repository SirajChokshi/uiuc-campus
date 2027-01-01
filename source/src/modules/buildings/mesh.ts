import type { Polygon, XZ } from '../../core/data.ts';
import type { Facade } from './realism/facades.ts';
import type { Drips } from './realism/facades-drip.ts';
import { edgesOf, offsetRing, triangulate, type Edge, type Ring } from './poly.ts';

export type P3 = [number, number, number];
export interface Surf { c: number; s: number }

export const SURF = {
  plain: 0, brick: 1, stone: 2, concrete: 3, stucco: 4, siding: 5, panel: 6, slate: 7, shingle: 8,
  membrane: 9, seam: 10, wood: 11, tile: 12, glass: 13, lamp: 14, gravel: 15, louver: 16, door: 17, metal: 18, foliage: 19,
  brick2: 20, brick3: 21, sandstone: 22, copper: 23, terracotta: 24, dressed: 25, block: 26,
  brick_orange: 27, brick_deep_red: 28, brick_charcoal: 29, brick_painted: 30, brick_diaper: 31, stone_rough: 32, stone_granite: 33,
  block_split: 34, concrete_board: 35, concrete_precast: 36, stucco_timber: 37, shingle_wood: 38, panel_composite: 39, metal_corrugated: 40,
  panel_ribbed: 41, glass_grid: 42, panel_translucent: 43, solar: 44, wood_slat: 45,
} as const;

export const shade = (c: number, k: number) => {
  const f = (s: number) => Math.min(255, Math.max(0, Math.round(((c >> s) & 255) * k))) << s;
  return f(16) | f(8) | f(0);
};
export const mixc = (a: number, b: number, t: number) => {
  const f = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return f(16) | f(8) | f(0);
};

export interface Cut {
  s0: number; s1: number; y0: number; y1: number;
  coat?: Surf; blank?: boolean;
}

export class MeshBuf {
  f: Float32Array;
  c: Uint8Array;
  idx: Uint32Array;
  constructor(cap = 4096) { this.f = new Float32Array(10 * cap); this.c = new Uint8Array(4 * cap); this.idx = new Uint32Array(6 * cap); }
  nv = 0;
  ni = 0;
  col = 0xffffff; surf = 0; bay = 0; style = 0;
  facade: Facade | null = null;
  drips: Drips | null = null;

  room(nv: number, ni: number) {
    if (nv * 10 > this.f.length) {
      let n = Math.max(16, this.f.length / 10); while (n < nv) n *= 2;
      const f = new Float32Array(n * 10); f.set(this.f.subarray(0, this.nv * 10)); this.f = f;
      const c = new Uint8Array(n * 4); c.set(this.c.subarray(0, this.nv * 4)); this.c = c;
    }
    if (ni > this.idx.length) { let n = Math.max(24, this.idx.length); while (n < ni) n *= 2; const idx = new Uint32Array(n); idx.set(this.idx.subarray(0, this.ni)); this.idx = idx; }
  }

  paint(s: Surf, style = 0, bay = 0) { this.col = s.c; this.surf = s.s; this.style = style; this.bay = bay; return this; }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) {
    if ((this.nv + 1) * 10 > this.f.length) {
      const f = new Float32Array(this.f.length * 2); f.set(this.f); this.f = f;
      const c = new Uint8Array(this.c.length * 2); c.set(this.c); this.c = c;
    }
    const i = this.nv * 10, f = this.f;
    f[i] = x; f[i + 1] = y; f[i + 2] = z; f[i + 3] = nx; f[i + 4] = ny; f[i + 5] = nz;
    f[i + 6] = u; f[i + 7] = w; f[i + 8] = this.bay; f[i + 9] = this.style;
    const j = this.nv * 4, c = this.c;
    c[j] = (this.col >> 16) & 255; c[j + 1] = (this.col >> 8) & 255; c[j + 2] = this.col & 255; c[j + 3] = this.surf;
    return this.nv++;
  }
  tri(a: number, b: number, c: number) {
    if (this.ni + 3 > this.idx.length) { const n = new Uint32Array(this.idx.length * 2); n.set(this.idx); this.idx = n; }
    this.idx[this.ni++] = a; this.idx[this.ni++] = b; this.idx[this.ni++] = c;
  }
  q(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  face(p: P3[]) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    this.emit(p, nx, ny, nz);
  }
  private emit(p: P3[], nx: number, ny: number, nz: number) {
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-6) return;
    nx /= l; ny /= l; nz /= l;
    const h = Math.hypot(nx, nz);
    let tx = 1, tz = 0;
    if (h > 0.05) { tx = nz / h; tz = -nx / h; }
    const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx;
    const s = this.nv;
    for (let i = 0, n = p.length; i < n; i++) { const q = p[i], x = q[0], y = q[1], z = q[2]; this.v(x, y, z, nx, ny, nz, x * tx + z * tz, x * bx + y * by + z * bz); }
    for (let i = 1; i < p.length - 1; i++) this.tri(s, s + i, s + i + 1);
  }
  faceTo(p: P3[], dx: number, dy: number, dz: number) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    if (nx * dx + ny * dy + nz * dz < 0) this.face([...p].reverse()); else this.emit(p, nx, ny, nz);
  }

  cuts: { e: Edge; list: Cut[] } | null = null;
  stand?: ((e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) => boolean) | null;
  layCuts: ((hit: Cut[], s0: number, s1: number, y0: number, y1: number, quad: (s0: number, s1: number, y0: number, y1: number, k: Cut | undefined) => void) => void) | null = null;

  wall(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, o = 0, y1b = y1, y0b = y0) {
    if (this.facade && this.style && !o && this.cuts?.e === e && this.facade.coated(this, e, s0, s1, y0, y1, u0, v0)) return;
    if (this.cuts && this.cuts.e === e && y1b === y1 && y0b === y0) {
      const hit = this.cuts.list.filter((k) => k.s0 < s1 - 1e-4 && k.s1 > s0 + 1e-4 && k.y0 < y1 - 1e-4 && k.y1 > y0 + 1e-4);
      if (hit.length) {
        const col = this.col, surf = this.surf, style = this.style, bay = this.bay;
        const lay = this.layCuts;
        if (lay) {
          lay(hit, s0, s1, y0, y1, (a, b, p, q, k) => {
            if (k?.coat) { this.col = k.coat.c; this.surf = k.coat.s; if (k.blank && this.style) { this.style = 0; this.bay = 0; } }
            this.quad(e, a, b, p, q, u0 + a - s0, v0 + p - y0, o, q, p);
            this.col = col; this.surf = surf; this.style = style; this.bay = bay;
          });
          return;
        }
        const ys = [...new Set([y0, y1, ...hit.flatMap((k) => [k.y0, k.y1]).filter((v) => v > y0 && v < y1)])].sort((a, b) => a - b);
        for (let j = 0; j < ys.length - 1; j++) {
          const p = ys[j], q = ys[j + 1], mid = (p + q) / 2, row = hit.filter((k) => k.y0 <= mid && k.y1 >= mid);
          const xs = [...new Set([s0, s1, ...row.flatMap((k) => [k.s0, k.s1]).filter((v) => v > s0 && v < s1)])].sort((a, b) => a - b);
          const owner = (i: number) => { const c = (xs[i] + xs[i + 1]) / 2; for (let k = row.length - 1; k >= 0; k--) if (row[k].s0 <= c && row[k].s1 >= c) return row[k]; return undefined; };
          for (let i = 0; i < xs.length - 1;) {
            const k = owner(i);
            let n = i + 1;
            while (n < xs.length - 1 && owner(n) === k) n++;
            if (!k || k.coat) {
              if (k?.coat) { this.col = k.coat.c; this.surf = k.coat.s; if (k.blank && this.style) { this.style = 0; this.bay = 0; } }
              if (xs[n] - xs[i] > 1e-4 && q - p > 1e-4) this.quad(e, xs[i], xs[n], p, q, u0 + xs[i] - s0, v0 + p - y0, o, q, p);
              this.col = col; this.surf = surf; this.style = style; this.bay = bay;
            }
            i = n;
          }
        }
        return;
      }
    }
    this.quad(e, s0, s1, y0, y1, u0, v0, o, y1b, y0b);
  }

  private quad(e: Edge, s0: number, s1: number, y0: number, y1: number, u0: number, v0: number, o: number, y1b: number, y0b: number) {
    if (this.facade && !o && y1b === y1 && y0b === y0 && s1 - s0 > 1e-3 && y1 - y0 > 1e-3 && this.facade.quad(this, e, s0, s1, y0, y1, u0, v0)) return;
    const ax = e.a[0] + e.tx * s0 + e.nx * o, az = e.a[1] + e.tz * s0 + e.nz * o;
    const bx = e.a[0] + e.tx * s1 + e.nx * o, bz = e.a[1] + e.tz * s1 + e.nz * o, u1 = u0 + s1 - s0;
    this.q(this.v(ax, y0, az, e.nx, 0, e.nz, u0, v0), this.v(bx, y0b, bz, e.nx, 0, e.nz, u1, v0 + y0b - y0),
      this.v(bx, y1b, bz, e.nx, 0, e.nz, u1, v0 + y1b - y0), this.v(ax, y1, az, e.nx, 0, e.nz, u0, v0 + y1 - y0));
  }

  cap(poly: Polygon, y: number, down = false) {
    for (const [a, b, c] of triangulate(poly)) {
      const ny = down ? -1 : 1;
      const i = this.v(a[0], y, a[1], 0, ny, 0, a[0], -a[1]), j = this.v(b[0], y, b[1], 0, ny, 0, b[0], -b[1]), k = this.v(c[0], y, c[1], 0, ny, 0, c[0], -c[1]);
      if (down) this.tri(i, k, j); else this.tri(i, j, k);
    }
  }

  sweep(r: Ring, prof: [number, number][], skip?: (i: number) => boolean, gaps?: (i: number) => [number, number][] | undefined) {
    if (this.facade?.whole) { this.facade.sweep(this, r, prof, skip, gaps); return; }
    const rings = prof.map(([o]) => (o ? offsetRing(r, o) : r)), n = r.length;
    const mix = (R: Ring, i: number, j: number, t: number): XZ => [R[i][0] + (R[j][0] - R[i][0]) * t, R[i][1] + (R[j][1] - R[i][1]) * t];
    for (let i = 0; i < n; i++) {
      if (skip?.(i)) continue;
      const j = (i + 1) % n, open = gaps?.(i);
      let spans: [number, number][] = [[0, 1]];
      if (open?.length) {
        spans = [];
        let t = 0;
        for (const [a, b] of [...open].sort((p, q) => p[0] - q[0])) { if (a > t + 1e-4) spans.push([t, a]); t = Math.max(t, b); }
        if (t < 1 - 1e-4) spans.push([t, 1]);
      }
      for (const [a, b] of spans) for (let k = 0; k < prof.length - 1; k++) {
        const A = rings[k], B = rings[k + 1], y0 = prof[k][1], y1 = prof[k + 1][1];
        const p0 = a ? mix(A, i, j, a) : A[i], p1 = b < 1 ? mix(A, i, j, b) : A[j], p2 = b < 1 ? mix(B, i, j, b) : B[j], p3 = a ? mix(B, i, j, a) : B[i];
        this.face([[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [p2[0], y1, p2[1]], [p3[0], y1, p3[1]]]);
      }
    }
  }

  box(cx: number, y0: number, cz: number, sx: number, sy: number, sz: number, ux = 1, uz = 0, open = 1) {
    const hx = (ux * sx) / 2, hz = (uz * sx) / 2, kx = (-uz * sz) / 2, kz = (ux * sz) / 2, y1 = y0 + sy;
    const A = boxQ[0], B = boxQ[1], C = boxQ[2], D = boxQ[3];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      const ax = cx + (i < 2 ? -hx : hx) + (i === 1 || i === 2 ? kx : -kx), az = cz + (i < 2 ? -hz : hz) + (i === 1 || i === 2 ? kz : -kz);
      const bx = cx + (j < 2 ? -hx : hx) + (j === 1 || j === 2 ? kx : -kx), bz = cz + (j < 2 ? -hz : hz) + (j === 1 || j === 2 ? kz : -kz);
      set(A, ax, y0, az); set(B, bx, y0, bz); set(C, bx, y1, bz); set(D, ax, y1, az);
      this.face(boxQ);
    }
    if (open !== 3) {
      set(A, cx - hx - kx, y1, cz - hz - kz); set(B, cx - hx + kx, y1, cz - hz + kz); set(C, cx + hx + kx, y1, cz + hz + kz); set(D, cx + hx - kx, y1, cz + hz - kz);
      if (!(open & 2)) this.face(boxQ);
      if (!(open & 1)) { for (const q of boxQ) q[1] = y0; this.face(boxDown); }
    }
  }

  private around(s0: number, s1: number, y0: number, y1: number, put: (a: number, b: number, p: number, q: number) => void) {
    const cuts = this.cuts!, hit = cuts.list.filter((k) => (!k.coat || k.blank) && k.s0 < s1 && k.s1 > s0 && k.y0 < y1 && k.y1 > y0);
    if (!hit.length) return false;
    this.cuts = null;
    if (y1 - y0 > 2.5 && y1 - y0 > s1 - s0) {
      let t = y0;
      for (const c of hit.sort((p, q) => p.y0 - q.y0)) { if (c.y0 > t + 0.3) put(s0, s1, t, c.y0); t = Math.max(t, c.y1); }
      if (y1 > t + 0.3) put(s0, s1, t, y1);
    } else if (s1 - s0 >= 3) {
      let t = s0;
      for (const c of hit.sort((p, q) => p.s0 - q.s0)) { if (c.s0 > t + 0.05) put(t, c.s0, y0, y1); t = Math.max(t, c.s1); }
      if (s1 > t + 0.05) put(t, s1, y0, y1);
    }
    this.cuts = cuts;
    return true;
  }

  coarse = false;

  ebox(e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) {
    if (this.cuts?.e === e && this.around(s0, s1, y0, y1, (a, b, p, q) => this.ebox(e, a, b, p, q, o0, o1, open))) return;
    if (o1 === 0.4 && this.stand?.(e, s0, s1, y0, y1, o0, o1)) return;
    if (this.facade?.ebox(this, e, s0, s1, y0, y1, o0, o1, open)) return;
    if (this.coarse && s1 > s0 && y1 > y0 && o1 > o0 && e.nx * e.tz - e.nz * e.tx < 0) {
      const w = s1 - s0, h = y1 - y0, d = o1 - o0, A = boxQ[0], B = boxQ[1], C = boxQ[2], D = boxQ[3];
      const P = (q: P3, s: number, y: number, o: number) => set(q, e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o);
      const big = Math.max(w, h, d), least = Math.min(0.12, (w + h + d - big - Math.min(w, h, d)) * 0.9);
      if (w >= least && h >= least) {
        this.quad(e, s0, s1, y0, y1, s0, y0, o1, y1, y0);
        if (o0 > 0.01) { P(A, s1, y0, o0); P(B, s0, y0, o0); P(C, s0, y1, o0); P(D, s1, y1, o0); this.face(boxQ); }
      }
      if (d >= least && h >= least) {
        P(A, s0, y0, o0); P(B, s0, y0, o1); P(C, s0, y1, o1); P(D, s0, y1, o0); this.face(boxQ);
        P(A, s1, y0, o1); P(B, s1, y0, o0); P(C, s1, y1, o0); P(D, s1, y1, o1); this.face(boxQ);
      }
      if (w >= least && d >= least) {
        P(A, s0, y1, o0); P(B, s0, y1, o1); P(C, s1, y1, o1); P(D, s1, y1, o0);
        if (!(open & 2)) this.face(boxQ);
        if (!(open & 1)) { A[1] = B[1] = C[1] = D[1] = y0; this.face(boxDown); }
      }
      return;
    }
    const s = (s0 + s1) / 2, o = (o0 + o1) / 2;
    this.box(e.a[0] + e.tx * s + e.nx * o, y0, e.a[1] + e.tz * s + e.nz * o, s1 - s0, y1 - y0, o1 - o0, e.tx, e.tz, open);
  }

  relief(e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lite = false) {
    if (this.cuts?.e === e && this.around(s0, s1, y0, y1, (a, b, p, q) => this.relief(e, a, b, p, q, d, lite))) return;
    if (!lite && this.facade?.relief(this, e, s0, s1, y0, y1, d)) return;
    const [A, B, C, D] = boxQ, P = (q: P3, s: number, y: number, o: number) => set(q, e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o);
    this.wall(e, s0, s1, y0, y1, s0, y0, d);
    P(A, s0, y1, d); P(B, s1, y1, d); P(C, s1, y1, 0); P(D, s0, y1, 0); this.face(boxQ);
    if (lite) return;
    P(A, s0, y0, 0); P(B, s1, y0, 0); P(C, s1, y0, d); P(D, s0, y0, d); this.face(boxQ);
    P(A, s0, y0, 0); P(B, s0, y0, d); P(C, s0, y1, d); P(D, s0, y1, 0); this.face(boxQ);
    P(A, s1, y0, d); P(B, s1, y0, 0); P(C, s1, y1, 0); P(D, s1, y1, d); this.face(boxQ);
  }

  cyl(cx: number, y0: number, cz: number, r0: number, r1: number, h: number, n = 8, top = true) {
    const s = this.nv, k = (r0 - r1) / (h || 1), l = Math.hypot(1, k);
    for (let i = 0; i <= n; i++) {
      const a = (-i / n) * Math.PI * 2, x = Math.cos(a), z = Math.sin(a);
      this.v(cx + x * r0, y0, cz + z * r0, x / l, k / l, z / l, (i / n) * 6.283 * r0, 0);
      this.v(cx + x * r1, y0 + h, cz + z * r1, x / l, k / l, z / l, (i / n) * 6.283 * r0, h);
    }
    for (let i = 0; i < n; i++) this.q(s + i * 2, s + i * 2 + 2, s + i * 2 + 3, s + i * 2 + 1);
    if (top && r1 > 0.01) {
      const c = this.v(cx, y0 + h, cz, 0, 1, 0, 0, 0);
      for (let i = 0; i < n; i++) { const a = (-i / n) * Math.PI * 2; this.v(cx + Math.cos(a) * r1, y0 + h, cz + Math.sin(a) * r1, 0, 1, 0, Math.cos(a) * r1, Math.sin(a) * r1); }
      for (let i = 0; i < n; i++) this.tri(c, c + 1 + i, c + 1 + ((i + 1) % n));
    }
  }

  beam(a: P3, b: P3, w: number) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let ux = -dz, uy = 0, uz = dx; let ul = Math.hypot(ux, uz);
    if (ul < 1e-3) { ux = 1; uz = 0; ul = 1; }
    ux /= ul; uz /= ul;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const h = w / 2, o = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [(ux * i + vx * j) * h, (uy * i + vy * j) * h, (uz * i + vz * j) * h]);
    for (let i = 0; i < 4; i++) {
      const p = o[i], q = o[(i + 1) % 4];
      this.faceTo([[a[0] + p[0], a[1] + p[1], a[2] + p[2]], [b[0] + p[0], b[1] + p[1], b[2] + p[2]], [b[0] + q[0], b[1] + q[1], b[2] + q[2]], [a[0] + q[0], a[1] + q[1], a[2] + q[2]]], p[0] + q[0], p[1] + q[1], p[2] + q[2]);
    }
  }

  prism(r: Ring, y0: number, y1: number, top = true) {
    for (const e of edgesOf(r)) this.wall(e, 0, e.len, y0, y1, 0, y0);
    if (top) this.cap([r], y1);
  }
}

const boxQ: P3[] = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]], boxDown = [...boxQ].reverse();
const set = (q: P3, x: number, y: number, z: number) => { q[0] = x; q[1] = y; q[2] = z; };

export const at = (e: Edge, s: number, y: number, o = 0): P3 => [e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o];
export const moreBrick = new Set<number>();
export const isBrick = (s: number) => (s > SURF.wood_slat && moreBrick.has(s)) || s === SURF.brick || s === SURF.brick2 || s === SURF.brick3 || (s >= SURF.brick_orange && s <= SURF.brick_diaper);
export const moreLimestone = new Set<number>();
export const isLimestone = (s: number) => (s > SURF.wood_slat && moreLimestone.has(s)) || s === SURF.stone || s === SURF.dressed || s === SURF.sandstone || s === SURF.stone_rough;
export const isStone = (s: number) => s === SURF.stone || s === SURF.sandstone || s === SURF.terracotta || s === SURF.stone_rough || s === SURF.stone_granite;
export const edgeAB = (a: XZ, b: XZ): Edge => { const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9, tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len; return { a, b, len, tx, tz, nx: -tz, nz: tx }; };
export const pt2 = (e: Edge, s: number, o = 0): XZ => [e.a[0] + e.tx * s + e.nx * o, e.a[1] + e.tz * s + e.nz * o];

export function bowArc(s0: number, s1: number, d: number, n: number): XZ[] {
  const hw = (s1 - s0) / 2, c = s0 + hw;
  if (d > hw) return Array.from({ length: n + 1 }, (_, i): XZ => { const t = (i / n) * Math.PI; return [c - hw * Math.cos(t), d * Math.sin(t)]; });
  const R = (hw * hw + d * d) / (2 * d), A = Math.asin(Math.min(1, hw / R));
  return Array.from({ length: n + 1 }, (_, i): XZ => { const t = -A + (2 * A * i) / n; return [c + R * Math.sin(t), d - R + R * Math.cos(t)]; });
}
export function outAt(o: XZ[], s: number) {
  for (let i = 1; i < o.length; i++) if (s <= o[i][0]) { const a = o[i - 1], b = o[i]; return b[0] - a[0] < 1e-9 ? Math.max(a[1], b[1]) : a[1] + ((b[1] - a[1]) * Math.max(0, s - a[0])) / (b[0] - a[0]); }
  return 0;
}
export function bowSlab(b: MeshBuf, e: Edge, o: XZ[], y0: number, y1: number, under = true) {
  for (let i = 1; i < o.length; i++) {
    const f = edgeAB(pt2(e, o[i - 1][0], o[i - 1][1]), pt2(e, o[i][0], o[i][1]));
    b.wall(f, 0, f.len, y0, y1, 0, y0);
  }
  b.faceTo(o.map(([s, d]) => at(e, s, y1, d)), 0, 1, 0);
  if (under) b.faceTo(o.map(([s, d]) => at(e, s, y0, d)), 0, -1, 0);
}
