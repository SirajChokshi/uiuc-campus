import { MeshBuf, SURF, shade, type P3, type Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';
import { ALL, B, L, Pen, R, T } from './facades-mesh.ts';
import type { KitWall, Opts, SiteKit } from './mf-site-kit.ts';

export { ALL, B, L, R, T };
export type P2 = [number, number];
export type Profile = P2[];

export interface PartOpts extends Opts {
  surf?: Surf;
  o?: number;
}

export const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
export const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });
export const MAT = {
  stone: paint(0xcfc6b0, SURF.dressed), concrete: paint(0xa8a49b, SURF.concrete), iron: paint(0x2a2c2e, SURF.metal),
  steel: paint(0x9a9ea1, SURF.metal), brass: paint(0xb08d4a, SURF.metal), white: paint(0xe6e2d8), dark: paint(0x1c1d1f),
  glass: paint(0x56666c, SURF.glass), lamp: paint(0xffd29a, SURF.lamp), wood: paint(0x7a5a40, SURF.wood), leaf: paint(0x4f6a34, SURF.foliage),
};

export const hash = (a: number, b = 0) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: P3, b: P3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const area2 = (p: P2[]) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[i], r = p[(i + 1) % p.length]; a += q[0] * r[1] - r[0] * q[1]; } return a / 2; };

export class Brush extends Pen {
  w!: KitWall;
  lod = 0;
  hi = true;
  close = false;
  col = false;
  base = 0;
  off = 0;

  override v(s: number, y: number, o: number, ns: number, ny: number, no: number, ao = 1, u?: number, w?: number) {
    const e = this.e, k = 0.5 + 0.5 * (ao < 0 ? 0 : ao > 1 ? 1 : ao);
    y += this.base; o += this.off;
    if (u === undefined) {
      const a = ns < 0 ? -ns : ns, b = ny < 0 ? -ny : ny, c = no < 0 ? -no : no;
      if (c >= a && c >= b) { u = s; w = y; } else if (a >= b) { u = ns > 0 ? s - o : s + o; w = y; } else { u = s; w = ny > 0 ? y - o : y + o; }
    }
    return this.m.v(e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o, (e.tx * ns + e.nx * no) * k, ny * k, (e.tz * ns + e.nz * no) * k, u, w!);
  }
  override block(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, bev = 0.012, ao = 1, sides = ALL, root = 0.72) {
    super.block(s0, s1, y0, y1, o0, o1, this.close ? bev : 0, ao, sides, root);
  }
  use(s: Surf, k = 1) { this.paint(k === 1 ? s.c : shade(s.c, k), s.s); return this; }

  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, bev = 0.012, sides = ALL, ao = 1) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    if (this.lod > 1) { this.front(s0, s1, y0, y1, o1, ao); return; }
    this.block(s0, s1, y0, y1, o0, o1, this.hi ? bev : 0, ao, sides, o0 > 0.02 ? 0.9 : 0.72);
  }
  cube(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, bev = 0.01, sides = ALL, ao = 1) {
    this.block(s0, s1, y0, y1, o0, o1, this.hi ? bev : 0, ao, sides, 0.92);
    this.quad([s0, y0, o0, s1, y0, o0, s1, y1, o0, s0, y1, o0], 0, 0, -1, ao * 0.85);
  }
  q(a: P3, b: P3, c: P3, d: P3, n: P3, k0 = 1, k1 = k0) { this.quad([a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], d[0], d[1], d[2]], n[0], n[1], n[2], k0, k1); }

  face(p: P3[], n: P3, ao = 1) {
    let x = 0, y = 0, z = 0;
    for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); }
    const l = Math.sqrt(x * x + y * y + z * z);
    if (l < 1e-9) return;
    const flip = x * n[0] + y * n[1] + z * n[2] < 0, k = (flip ? -1 : 1) / l, i0 = this.m.nv;
    for (const q of p) this.v(q[0], q[1], q[2], x * k, y * k, z * k, ao);
    for (let i = 1; i < p.length - 1; i++) if (flip) this.m.tri(i0, i0 + i + 1, i0 + i); else this.m.tri(i0, i0 + i, i0 + i + 1);
  }

  sheet(pts: P2[], o: number, dir = 1, ao = 1) {
    const T3 = tris(pts), i0 = this.m.nv;
    for (const p of pts) this.v(p[0], p[1], o, 0, 0, dir, ao);
    for (let i = 0; i < T3.length; i += 3) if (dir > 0) this.m.tri(i0 + T3[i], i0 + T3[i + 1], i0 + T3[i + 2]); else this.m.tri(i0 + T3[i], i0 + T3[i + 2], i0 + T3[i + 1]);
  }

  slab(pts: P2[], o0: number, o1: number, back = false, ao = 1) {
    const P = area2(pts) < 0 ? [...pts].reverse() : pts;
    if (P.length <= 4) this.poly(P, o1, ao); else this.sheet(P, o1, 1, ao);
    if (back) this.sheet(P, o0, -1, ao * 0.85);
    if (this.lod < 2 && o1 - o0 > 0.003) this.loop(P, o1, P, o0, false, ao * 0.95, ao * (o0 > 0.02 ? 0.9 : 0.72), true, true);
  }

  private cap(P: P2[], at: (p: P2) => P3, ns: number, ny: number, no: number, ao: number) {
    const T3 = tris(P);
    if (T3.length < 3) return;
    const i0 = this.m.nv;
    for (const p of P) { const q = at(p); this.v(q[0], q[1], q[2], ns, ny, no, ao); }
    const a = at(P[T3[0]]), b = at(P[T3[1]]), c = at(P[T3[2]]), flip = dot(cross(sub(b, a), sub(c, a)), [ns, ny, no]) < 0;
    for (let i = 0; i < T3.length; i += 3) if (flip) this.m.tri(i0 + T3[i], i0 + T3[i + 2], i0 + T3[i + 1]); else this.m.tri(i0 + T3[i], i0 + T3[i + 1], i0 + T3[i + 2]);
  }

  cheek(pts: P2[], s0: number, s1: number, ao = 1, open = false) {
    const P = area2(pts) < 0 ? [...pts].reverse() : pts;
    this.cap(P, (p) => [s0, p[1], p[0]], -1, 0, 0, ao * 0.92);
    this.cap(P, (p) => [s1, p[1], p[0]], 1, 0, 0, ao * 0.92);
    const n = P.length;
    for (let i = 0; i < n; i++) {
      const a = P[i], b = P[(i + 1) % n];
      if (!open && a[0] <= 0.001 && b[0] <= 0.001) continue;
      const ny = -(b[0] - a[0]), no = b[1] - a[1], k = ao * (ny < -0.001 ? 0.82 : 1);
      this.quad([s0, a[1], a[0], s1, a[1], a[0], s1, b[1], b[0], s0, b[1], b[0]], 0, ny, no, k);
    }
  }

  lathe(s: number, o: number, prof: P2[], n = 12, ao = 1, flat = false, turn = 0) {
    if (!this.hi) n = Math.max(flat ? n : 5, Math.min(n, this.lod > 1 ? 4 : 6));
    else if (!this.close && !flat && n > 6) n = Math.max(6, Math.round(n * 0.6));
    const m = prof.length - 1, N: P2[] = [];
    for (let i = 0; i < m; i++) { const dr = prof[i + 1][0] - prof[i][0], dy = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dy) || 1; N.push([dy / l, -dr / l]); }
    const sm = (i: number, j: number): P2 => { const a = N[i], b = N[j]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.75) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
    for (let i = 0; i < m; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1];
      if (Math.abs(r1 - r0) + Math.abs(y1 - y0) < 1e-5) continue;
      const A = sm(i, i - 1), C = sm(i, i + 1), k = ao * (N[i][1] < -0.3 ? 0.8 : 1);
      if (flat) {
        for (let j = 0; j < n; j++) {
          const a = turn + (j / n) * 6.2832, b = turn + ((j + 1) / n) * 6.2832, c = (a + b) / 2;
          this.quad([s + Math.cos(a) * r0, y0, o + Math.sin(a) * r0, s + Math.cos(b) * r0, y0, o + Math.sin(b) * r0, s + Math.cos(b) * r1, y1, o + Math.sin(b) * r1, s + Math.cos(a) * r1, y1, o + Math.sin(a) * r1], Math.cos(c) * N[i][0], N[i][1], Math.sin(c) * N[i][0], k);
        }
        continue;
      }
      const i0 = this.m.nv, G = ring(n, turn);
      for (let j = 0; j <= n; j++) {
        const c = G[j * 2], d = G[j * 2 + 1], u = (j / n) * 6.28 * r0;
        this.v(s + c * r0, y0, o + d * r0, c * A[0], A[1], d * A[0], k, u, y0);
        this.v(s + c * r1, y1, o + d * r1, c * C[0], C[1], d * C[0], k, u, y1);
      }
      for (let j = 0; j < n; j++) { const a = i0 + j * 2; this.m.q(a, a + 1, a + 3, a + 2); }
    }
  }
  cyl(s: number, o: number, y0: number, y1: number, r: number, n = 10, r1 = r, caps = true) {
    this.lathe(s, o, caps ? [[0, y0], [r, y0], [r1, y1], [0, y1]] : [[r, y0], [r1, y1]], n);
  }
  ball(s: number, y: number, o: number, r: number, n = 8, sy = 1, rings = 5) {
    const k = this.close ? rings : Math.min(rings, 3), p: P2[] = [];
    for (let i = 0; i <= k; i++) { const a = -Math.PI / 2 + (i / k) * Math.PI; p.push([Math.max(0, Math.cos(a) * r), y + Math.sin(a) * r * sy]); }
    this.lathe(s, o, p, n);
  }

  tube(path: P3[], r: number, n = 6, caps = true, ao = 1) {
    if (path.length < 2) return;
    if (!this.hi) n = Math.min(n, 4); else if (!this.close) n = Math.min(n, 5);
    const D = path.slice(1).map((p, i) => unit(sub(p, path[i])));
    let U = unit(cross(D[0], Math.abs(D[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
    const i0 = this.m.nv, w = n + 1;
    let acc = 0;
    for (let i = 0; i < path.length; i++) {
      const d0 = D[Math.max(0, i - 1)], d1 = D[Math.min(D.length - 1, i)], t = unit([d0[0] + d1[0], d0[1] + d1[1], d0[2] + d1[2]]);
      const dt = dot(U, t);
      U = unit([U[0] - t[0] * dt, U[1] - t[1] * dt, U[2] - t[2] * dt]);
      const W = cross(t, U), p = path[i];
      if (i) acc += Math.hypot(...sub(p, path[i - 1]));
      for (let k = 0; k <= n; k++) {
        const a = (k / n) * 6.2832, c = Math.cos(a), d = Math.sin(a), x = U[0] * c + W[0] * d, y = U[1] * c + W[1] * d, z = U[2] * c + W[2] * d;
        this.v(p[0] + x * r, p[1] + y * r, p[2] + z * r, x, y, z, ao, acc, (k / n) * 6.28 * r);
      }
    }
    for (let i = 0; i + 1 < path.length; i++) for (let k = 0; k < n; k++) { const a = i0 + i * w + k; this.m.q(a, a + 1, a + 1 + w, a + w); }
    if (caps && this.close) {
      const e = i0 + (path.length - 1) * w;
      for (let k = 1; k < n - 1; k++) { this.m.tri(i0, i0 + k + 1, i0 + k); this.m.tri(e, e + k, e + k + 1); }
    }
  }

  bar(a: P3, b: P3, w: number, h = w, ao = 1, caps = false) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-6) return;
    const x = dx / l, y = dy / l, z = dz / l;
    let ux: number, uy: number, uz: number;
    if (Math.abs(y) < 0.95) { const q = Math.sqrt(x * x + z * z); ux = -z / q; uy = 0; uz = x / q; } else { const q = Math.sqrt(x * x + y * y); ux = y / q; uy = -x / q; uz = 0; }
    const vx = uy * z - uz * y, vy = uz * x - ux * z, vz = ux * y - uy * x;
    const W = w / 2, H = h / 2, m = this.m;
    const side = (nx: number, ny: number, nz: number, r: number, ex: number, ey: number, ez: number) => {
      const k = ny < -1e-4 ? ao * 0.8 : ao, cx = nx * r, cy = ny * r, cz = nz * r;
      const i = this.v(a[0] + cx + ex, a[1] + cy + ey, a[2] + cz + ez, nx, ny, nz, k);
      this.v(b[0] + cx + ex, b[1] + cy + ey, b[2] + cz + ez, nx, ny, nz, k);
      this.v(b[0] + cx - ex, b[1] + cy - ey, b[2] + cz - ez, nx, ny, nz, k);
      this.v(a[0] + cx - ex, a[1] + cy - ey, a[2] + cz - ez, nx, ny, nz, k);
      if ((y * -ez - z * -ey) * nx + (z * -ex - x * -ez) * ny + (x * -ey - y * -ex) * nz >= 0) m.q(i, i + 1, i + 2, i + 3); else m.q(i, i + 3, i + 2, i + 1);
    };
    side(ux, uy, uz, W, vx * H, vy * H, vz * H); side(-ux, -uy, -uz, W, vx * H, vy * H, vz * H);
    side(vx, vy, vz, H, ux * W, uy * W, uz * W); side(-vx, -vy, -vz, H, ux * W, uy * W, uz * W);
    if (caps) {
      const C = (p: P3) => [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]): P3 => [p[0] + ux * i * W + vx * j * H, p[1] + uy * i * W + vy * j * H, p[2] + uz * i * W + vz * j * H]);
      this.face(C(a), [-x, -y, -z], ao); this.face(C(b), [x, y, z], ao);
    }
  }
  strip(s: number, y0: number, y1: number, o: number, w: number, ns: number, no: number, ao = 1) {
    const ex = (no * w) / 2, ez = (-ns * w) / 2;
    this.quad([s - ex, y0, o - ez, s + ex, y0, o + ez, s + ex, y1, o + ez, s - ex, y1, o - ez], ns, 0, no, ao);
    this.quad([s - ex, y0, o - ez, s + ex, y0, o + ez, s + ex, y1, o + ez, s - ex, y1, o - ez], -ns, 0, -no, ao);
  }
  disc(s: number, y: number, o0: number, o1: number, r: number, n = 12, ao = 1) {
    if (!this.hi) n = Math.min(n, 6); else if (!this.close) n = Math.min(n, 8);
    const p: P2[] = [];
    for (let i = 0; i < n; i++) p.push([s + Math.cos((i / n) * 6.2832) * r, y + Math.sin((i / n) * 6.2832) * r]);
    this.poly(p, o1, ao);
    if (o1 - o0 > 0.002) this.loop(p, o1, p, o0, false, ao * 0.95, ao * 0.75);
  }

  sweep(n: number, sec: Profile, at: (i: number, a: number, b: number) => P3, dir: (i: number) => P3, up: (i: number) => P3, sign = 1, ao = 1, smoothPath = false) {
    const m = sec.length - 1, N: P2[] = [], len = [0];
    let deep = 1e-3;
    for (const p of sec) deep = Math.max(deep, p[0]);
    for (let j = 0; j < m; j++) { const da = sec[j + 1][0] - sec[j][0], db = sec[j + 1][1] - sec[j][1], l = Math.hypot(da, db) || 1e-9; N.push([(sign * db) / l, (-sign * da) / l]); len.push(len[j] + l); }
    const sm = (i: number, j: number): P2 => { const a = N[i], b = N[j]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.8) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
    const D: P3[] = [], U: P3[] = [];
    for (let i = 0; i < n - 1; i++) { D.push(dir(i)); U.push(up(i)); }
    const mix = (V: P3[], i: number, j: number) => (smoothPath && V[j] && dot(V[i], V[j]) > 0.8 ? unit([V[i][0] + V[j][0], V[i][1] + V[j][1], V[i][2] + V[j][2]]) : V[i]);
    let acc = 0;
    for (let i = 0; i < n - 1; i++) {
      const p0 = at(i, 0, 0), p1 = at(i + 1, 0, 0), seg = Math.hypot(...sub(p1, p0));
      if (seg < 1e-4) continue;
      const d0 = mix(D, i, i - 1), d1 = mix(D, i, i + 1), u0 = mix(U, i, i - 1), u1 = mix(U, i, i + 1);
      for (let j = 0; j < m; j++) {
        if (len[j + 1] - len[j] < 1e-5) continue;
        const A = sm(j, j - 1), C = sm(j, j + 1), mid: P3 = [D[i][0] * N[j][0] + U[i][0] * N[j][1], D[i][1] * N[j][0] + U[i][1] * N[j][1], D[i][2] * N[j][0] + U[i][2] * N[j][1]];
        const k = ao * (1 - Math.max(0, -mid[1]) * 0.25);
        const put = (e: number, q: P2, nn: P2, v: number) => {
          const p = at(i + e, q[0], q[1]), dd = e ? d1 : d0, uu = e ? u1 : u0, root = sign > 0 ? 0.7 + 0.3 * Math.min(1, Math.max(0, q[0]) / Math.min(deep, 0.25)) : 1;
          return this.v(p[0], p[1], p[2], dd[0] * nn[0] + uu[0] * nn[1], dd[1] * nn[0] + uu[1] * nn[1], dd[2] * nn[0] + uu[2] * nn[1], k * root, acc + e * seg, v);
        };
        const a = put(0, sec[j], A, len[j]), b = put(1, sec[j], A, len[j]), c = put(1, sec[j + 1], C, len[j + 1]), d = put(0, sec[j + 1], C, len[j + 1]);
        const t = sub(p1, p0), r = sub(at(i, sec[j + 1][0], sec[j + 1][1]), at(i, sec[j][0], sec[j][1]));
        if (dot(cross(t, r), mid) >= 0) this.m.q(a, b, c, d); else this.m.q(a, d, c, b);
      }
      acc += seg;
    }
  }

  endCap(sec: Profile, at: (a: number, b: number) => P3, n: P3, ao = 0.9) {
    const pts = sec.filter((p, i) => !i || Math.hypot(p[0] - sec[i - 1][0], p[1] - sec[i - 1][1]) > 1e-5);
    if (pts.length < 3) return;
    this.cap(pts, (p) => at(p[0], p[1]), n[0], n[1], n[2], ao);
  }

  sec(s: Profile) { return this.close ? s : simplify(s, this.hi ? 0.5 : this.lod); }

  run2(s0: number, s1: number, sec: Profile, wrap = true, ao = 1) {
    if (s1 - s0 < 1e-3) return;
    if (this.lod > 1) { const S = simplify(sec, 2); this.run(s0, s1, S, false, ao); return; }
    const S = this.sec(sec);
    if (wrap) { this.wrap(s0, s1, 0, S, ao); return; }
    this.sweep(2, S, (i, a, b) => [i ? s1 : s0, b, a], () => [0, 0, 1], () => [0, 1, 0], 1, ao);
    for (const [s, d] of [[s0, -1], [s1, 1]]) this.endCap(S, (a, b) => [s, b, a], [d, 0, 0], ao * 0.9);
  }

  wrap(s0: number, s1: number, o1: number, sec: Profile, ao = 1, o0 = 0) {
    const S = this.sec(sec);
    const P = (i: number, a: number, b: number): P3 => (i === 0 ? [s0 - a, b, o0] : i === 1 ? [s0 - a, b, o1 + a] : i === 2 ? [s1 + a, b, o1 + a] : [s1 + a, b, o0]);
    const D: P3[] = [[-1, 0, 0], [0, 0, 1], [1, 0, 0]];
    this.sweep(4, S, P, (i) => D[i], () => [0, 1, 0], 1, ao);
  }

  frameOn(path: P2[], sec: Profile, closed = false, ao = 1, smooth = false) {
    const S = this.sec(sec);
    const P = closed ? [...path, path[0]] : path, n = P.length;
    const N: P2[] = [];
    for (let i = 0; i < n - 1; i++) { const x = P[i + 1][0] - P[i][0], y = P[i + 1][1] - P[i][1], l = Math.hypot(x, y) || 1; N.push([-y / l, x / l]); }
    const M = P.map((_, i): P2 => {
      const a = N[i - 1] ?? (closed ? N[n - 2] : N[0]), b = N[i] ?? (closed ? N[0] : N[n - 2]), k = 1 / Math.max(0.4, 1 + a[0] * b[0] + a[1] * b[1]);
      return [(a[0] + b[0]) * k, (a[1] + b[1]) * k];
    });
    const at = (i: number, a: number, b: number): P3 => [P[i][0] + M[i][0] * a, P[i][1] + M[i][1] * a, b];
    this.sweep(n, S, at, (i) => [N[i][0], N[i][1], 0], () => [0, 0, 1], -1, ao, smooth);
    if (!closed && this.close) for (const [i, j] of [[0, 1], [n - 1, n - 2]]) this.endCap(S, (a, b) => at(i, a, b), [P[i][0] - P[j][0], P[i][1] - P[j][1], 0], ao * 0.85);
  }

  solid(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.m.ebox(this.e, s0, s1, y0 + this.base, y1 + this.base, o0 + this.off, o1 + this.off, 0); }
  ramp(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.quad([s0, y0, o0, s1, y0, o0, s1, y1, o1, s0, y1, o1], 0, 1, 0.1); }
}

function tris(P: P2[]): number[] {
  const n = P.length, out: number[] = [];
  if (n < 3) return out;
  const ccw = area2(P) >= 0, idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(ccw ? i : n - 1 - i);
  const turn = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let convex = true;
  for (let i = 0; i < n && convex; i++) if (turn(P[idx[i]], P[idx[(i + 1) % n]], P[idx[(i + 2) % n]]) < -1e-10) convex = false;
  if (convex) { for (let i = 1; i < n - 1; i++) out.push(idx[0], idx[i], idx[i + 1]); return out; }
  let i = 0, miss = 0;
  while (idx.length > 3 && miss < idx.length) {
    const m = idx.length, a = idx[(i + m - 1) % m], b = idx[i % m], c = idx[(i + 1) % m], A = P[a], Bp = P[b], C = P[c], t = turn(A, Bp, C);
    let ear = t > 1e-10;
    if (ear) for (const j of idx) {
      if (j === a || j === b || j === c) continue;
      const q = P[j];
      if (turn(A, Bp, q) >= 0 && turn(Bp, C, q) >= 0 && turn(C, A, q) >= 0) { ear = false; break; }
    }
    if (ear || Math.abs(t) <= 1e-10) { if (ear) out.push(a, b, c); idx.splice(i % m, 1); i = i % idx.length; miss = 0; } else { i = (i + 1) % m; miss++; }
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  else if (idx.length > 3) for (let j = 1; j < idx.length - 1; j++) out.push(idx[0], idx[j], idx[j + 1]);
  return out;
}

const rings = new Map<number, Float64Array>();
function ring(n: number, turn: number) {
  const make = () => { const r = new Float64Array((n + 1) * 2); for (let j = 0; j <= n; j++) { const a = turn + (j / n) * (Math.PI * 2); r[j * 2] = Math.cos(a); r[j * 2 + 1] = Math.sin(a); } return r; };
  if (turn) return make();
  let r = rings.get(n);
  if (!r) rings.set(n, (r = make()));
  return r;
}

const brush = new Brush();

interface Stamp { f: Float32Array; c: Uint8Array; idx: Uint32Array }
const stamps = new Map<string, Stamp>();
const LOCAL: Edge = { a: [0, 0], b: [1, 0], len: 1, tx: 1, tz: 0, nx: 0, nz: 1 };
let scratch: MeshBuf | undefined;

export function keyOf(name: string, o: object, ...more: (number | string | boolean | undefined | Surf)[]) {
  const val = (v: unknown) => (v && typeof v === 'object' ? `${(v as Surf).c}.${(v as Surf).s}` : typeof v === 'number' ? Math.round(v * 1000) : String(v));
  let k = name;
  for (const v of more) k += '|' + val(v);
  const rec = o as Record<string, unknown>;
  for (const p in rec) if (rec[p] !== undefined && p !== 'o' && p !== 'over' && p !== 'solid') k += `|${p}=${val(rec[p])}`;
  return k;
}

export function stamped(w: KitWall, key: string, s: number, y: number, b: [number, number, number, number, number, number], o: PartOpts | undefined, draw: (g: Brush) => void): boolean {
  const e = w.raw.e;
  return part(w, b, o, (g) => {
    const id = `${g.lod}${g.close ? 'c' : ''}${key}`;
    let st = stamps.get(id);
    if (!st) {
      const m = g.m, base = g.base, off = g.off, buf = (scratch ??= new MeshBuf(1024));
      buf.nv = buf.ni = 0; buf.col = m.col; buf.surf = m.surf;
      g.on(buf, LOCAL); g.base = 0; g.off = 0;
      try { draw(g); } finally { g.on(m, e); g.base = base; g.off = off; }
      st = { f: buf.f.slice(0, buf.nv * 10), c: buf.c.slice(0, buf.nv * 4), idx: buf.idx.slice(0, buf.ni) };
      if (stamps.size > 200) stamps.clear();
      stamps.set(id, st);
    }
    const m = g.m, v0 = m.nv, i0 = m.ni, nv = st.c.length / 4, src = st.f;
    m.room(v0 + nv, i0 + st.idx.length);
    const f = m.f, tx = e.tx, tz = e.tz, nx = e.nx, nz = e.nz, x0 = e.a[0] + tx * s + nx * g.off, z0 = e.a[1] + tz * s + nz * g.off, y0 = y + g.base;
    for (let i = 0, j = v0 * 10; i < src.length; i += 10, j += 10) {
      const a = src[i], c = src[i + 2], p = src[i + 3], q = src[i + 5];
      f[j] = x0 + tx * a + nx * c; f[j + 1] = src[i + 1] + y0; f[j + 2] = z0 + tz * a + nz * c;
      f[j + 3] = tx * p + nx * q; f[j + 4] = src[i + 4]; f[j + 5] = tz * p + nz * q;
      f[j + 6] = src[i + 6] + s; f[j + 7] = src[i + 7] + y0; f[j + 8] = 0; f[j + 9] = 0;
    }
    m.c.set(st.c, v0 * 4);
    for (let i = 0; i < st.idx.length; i++) m.idx[i0 + i] = st.idx[i] + v0;
    m.nv = v0 + nv; m.ni = i0 + st.idx.length;
  });
}

export function part(w: KitWall, b: [number, number, number, number, number, number], o: PartOpts | undefined, draw: (g: Brush) => void, solid?: (g: Brush) => void): boolean {
  const k = w.kit, col = !!k.col;
  if (col && (!solid || o?.solid === false)) return false;
  const off = o?.o ?? 0;
  return w.custom(b[0], b[1], b[2], b[3], b[4] + off, b[5] + off, col ? { solid: true, over: o?.over } : o, (m: MeshBuf, base: number) => {
    brush.on(m, w.raw.e);
    brush.w = w; brush.base = base; brush.off = off; brush.col = col;
    brush.lod = k.lod > 0 ? Math.min(2, k.lod) : k.fine ? 0 : 1; brush.hi = brush.lod === 0; brush.close = brush.hi && k.close !== false;
    m.style = 0; m.bay = 0;
    (col ? solid! : draw)(brush);
  });
}
export const levelOf = (w: KitWall) => (w.kit.lod > 0 ? Math.min(2, w.kit.lod) : w.kit.fine ? 0 : 1);
export const isClose = (w: KitWall) => levelOf(w) === 0 && w.kit.close !== false;
export const isCol = (w: KitWall) => !!w.kit.col;

export function worldPart(k: SiteKit, x: number, z: number, along: KitWall | number, draw: (g: Brush) => void, solid?: (g: Brush) => void, o?: PartOpts): boolean {
  const host = k.walls[0];
  if (!host) return false;
  const a = typeof along === 'number' ? (along * Math.PI) / 180 : 0;
  const tx = typeof along === 'number' ? Math.cos(a) : along.raw.e.tx, tz = typeof along === 'number' ? Math.sin(a) : along.raw.e.tz;
  const e: Edge = { a: [x, z], b: [x + tx, z + tz], len: 1, tx, tz, nx: -tz, nz: tx };
  const f = (g: Brush, fn: (g: Brush) => void) => { g.on(g.m, e); fn(g); };
  return part(host, [0, 0, 0, 0, 0, 0], { ...o, over: true }, (g) => f(g, draw), solid && ((g) => f(g, solid)));
}


export function simplify(sec: Profile, lod: number): Profile {
  if (lod <= 0 || sec.length <= 4) return sec;
  const tol = lod > 1 ? 0.12 : lod >= 1 ? 0.035 : 0.012;
  const keep = sec.map(() => false);
  keep[0] = keep[sec.length - 1] = true;
  const dp = (i: number, j: number) => {
    let best = -1, bd = tol;
    const a = sec[i], b = sec[j], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1e-9;
    for (let k = i + 1; k < j; k++) { const d = Math.abs((sec[k][0] - a[0]) * dy - (sec[k][1] - a[1]) * dx) / l; if (d > bd) { bd = d; best = k; } }
    if (best > 0) { keep[best] = true; dp(i, best); dp(best, j); }
  };
  dp(0, sec.length - 1);
  return sec.filter((_, i) => keep[i]);
}

export type Curve = 'ogee' | 'cyma' | 'cavetto' | 'ovolo' | 'torus' | 'chamfer' | 'fillet' | 'step';

export class Section {
  p: Profile;
  o: number; y: number;
  constructor(y: number, o = 0) { this.o = o; this.y = y; this.p = [[o, y]]; }
  to(o: number, y = this.y) { this.p.push([o, y]); this.o = o; this.y = y; return this; }
  out(d: number) { return this.to(this.o + d); }
  up(h: number) { return this.to(this.o, this.y + h); }
  add(c: Curve, h: number, d: number, n = 5) {
    const o = this.o, y = this.y, f = (fn: (t: number) => number, m = n) => { for (let i = 1; i <= m; i++) this.to(o + d * fn(i / m), y + (h * i) / m); };
    switch (c) {
      case 'ogee': f((t) => (t < 0.5 ? 0.5 * Math.sin(t * Math.PI) : 1 - 0.5 * Math.sin(t * Math.PI)), 6); break;
      case 'cyma': f((t) => 0.5 - 0.5 * Math.cos(t * Math.PI), 6); break;
      case 'cavetto': for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI / 2; this.to(o + d * (1 - Math.cos(a)), y + h * Math.sin(a)); } break;
      case 'ovolo': for (let i = 1; i <= n; i++) { const a = (i / n) * Math.PI / 2; this.to(o + d * Math.sin(a), y + h * (1 - Math.cos(a))); } break;
      case 'torus': for (let i = 1; i <= n + 1; i++) { const a = -Math.PI / 2 + (i / (n + 1)) * Math.PI; this.to(o + d * Math.cos(a), y + (h * (1 + Math.sin(a))) / 2); } break;
      case 'chamfer': this.to(o + d, y + h); break;
      case 'fillet':
      case 'step': this.to(o + d).up(h); break;
      default: { const never: never = c; return never; }
    }
    return this;
  }
  close(fall = 0.02, o = 0) { return this.to(o, this.y + fall).p; }
}

export function hideDoorLamp(w: KitWall, s0: number, s1: number, y0: number, y1: number, reach = 0.9) {
  const k = w.kit;
  if (k.col || k.lod > 0) return;
  const m = k.m, f = m.f, c = m.c, e = w.raw.e, base = k.model.base;
  const inside = (i: number) => {
    const j = i * 4, r = c[j], g = c[j + 1], b = c[j + 2], sf = c[j + 3];
    if (!(sf === SURF.lamp || (sf === SURF.metal && r === 0x2e && g === 0x30 && b === 0x33))) return false;
    const q = i * 10, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], s = dx * e.tx + dz * e.tz, o = dx * e.nx + dz * e.nz, y = f[q + 1] - base;
    return s > s0 && s < s1 && y > y0 && y < y1 && o > -0.6 && o < reach;
  };
  for (let t = m.ni - 3, stop = Math.max(0, m.ni - 150000); t >= stop; t -= 3) {
    const a = m.idx[t];
    if (c[a * 4 + 3] !== SURF.lamp && c[a * 4 + 3] !== SURF.metal) continue;
    if (inside(a) && inside(m.idx[t + 1]) && inside(m.idx[t + 2])) m.idx[t + 1] = m.idx[t + 2] = a;
  }
}
