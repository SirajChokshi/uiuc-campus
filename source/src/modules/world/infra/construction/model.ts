import { afterDrawing } from '../../hillclimb/mem-wsub.ts';
import type { Terrain } from '../../terrain.ts';
import { Kit, capOf, iBeam, type V } from '../kit.ts';

export const LUMBER = 'constr_lumber', SHEATH = 'constr_sheath';
export const SCREEN = 0, BOARD = 64, DEBRIS = 128, CHAIN = 200;
export const C = {
  yellow: 0xe0a21c, amber: 0xe88a14, orange: 0xf05a10, safety: 0xffc21a, white: 0xe4e2dc, cream: 0xd9d2c0, grey: 0x8a8d8f, dark: 0x34373a, black: 0x242424,
  rubber: 0x2a2a2a, red: 0xb3261e, blue: 0x2457a0, green: 0x2f5a3c, navy: 0x1c2c50, illini: 0xe84a27, galv: 0xb4b8ba, chrome: 0xdfe3e6, pine: 0xf0d2a0, ply: 0xd9b482, osb: 0xc9a26a,
};

export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

export type Mat = [string, number, number?];
export const paint = (c: number, w = 0.15): Mat => ['painted', c, w * 0.65];
export const metal = (c: number, w = 0.1): Mat => ['steel', c, w];
export const matte = (c: number, w = 0.2): Mat => ['matte', c, w];
export const wood = (c = C.pine, w = 0.25): Mat => [LUMBER, c, w];
export const sheath = (c: number, w = 0.15): Mat => [SHEATH, c, w];
export const CMU: Mat = ['tinted', 0x9a968e, 0.4];
export const GLASS: Mat = ['glass', 0xffffff, 0], RUBBER: Mat = ['tinted', 0x3a3836, 0.1], RUST: Mat = ['rust', 0xffffff, 0.5], CONC: Mat = ['concrete', 0xffffff, 0.3];

export class Mdl {
  k: Kit; f: Kit | null; lod: number; cur: Kit; m: Mat = CONC;
  net: Kit | null = null;
  glow: Kit | null = null;
  constructor(k: Kit, f: Kit | null, lod: number) { this.k = k; this.f = lod ? null : f; this.lod = lod; this.cur = k; }
  get hi() { return this.lod === 0; }
  get far() { return this.lod === 2; }
  frame(x: number, y: number, z: number, yaw: number) { this.k.frame(x, y, z, yaw); this.f?.frame(x, y, z, yaw); this.net?.frame(x, y, z, yaw); this.glow?.frame(x, y, z, yaw); return this; }
  mat(m: Mat, k = 1) { this.m = m; this.cur.paint(m[0], m[1], k, m[2] ?? 0.25); return this; }
  shade(k: number) { this.cur.shade(this.m[1], k); return this; }
  fine(fn: () => void) {
    if (!this.f) return;
    const c = this.cur, m = this.m;
    this.cur = this.f; this.mat(m);
    fn();
    this.cur = c; this.mat(m);
  }
  P(x: number, y: number, z: number) { return this.cur.P(x, y, z); }
  seg(n: number) { return this.lod === 0 ? n : this.lod === 1 ? Math.max(4, n >> 1) : Math.max(3, Math.min(6, n / 3) | 0); }
  ax(v: V): V { const k = this.cur; return [v[0] * k.cs + v[2] * k.sn, v[1], -v[0] * k.sn + v[2] * k.cs]; }

  box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.03, bottom = true) {
    if (this.lod === 0 && r > 0.004 && Math.min(w, h, d) > r * 2.5) this.cur.bevel(x, y, z, w, h, d, r, bottom);
    else this.cur.box(x, y, z, w, h, d, bottom);
  }
  bar(a: V, b: V, w: number, h = w) {
    const k = this.cur, A = k.P(a[0], a[1], a[2]), B = k.P(b[0], b[1], b[2]);
    this.wbar(A, B, w, h);
  }
  rbar(a: V, b: V, w: number, h = w) { if (this.hi) this.cur.beam(a, b, w, h, Math.min(0.02, w * 0.2)); else this.bar(a, b, w, h); }
  wbar(A: V, B: V, w: number, h = w, caps = false) {
    const D = sub(B, A), l = Math.hypot(D[0], D[1], D[2]);
    if (l < 1e-4) return;
    const Z = [D[0] / l, D[1] / l, D[2] / l], X = norm(cross(Math.abs(Z[1]) > 0.97 ? [1, 0, 0] : [0, 1, 0], Z)), Y = cross(Z, X), k = this.cur;
    const c = [add(add(A, X, -w / 2), Y, -h / 2), add(add(A, X, w / 2), Y, -h / 2), add(add(A, X, w / 2), Y, h / 2), add(add(A, X, -w / 2), Y, h / 2)];
    const N = [Y.map((v) => -v), X, Y, X.map((v) => -v)];
    for (let i = 0; i < 4; i++) {
      const p = c[i], q = c[(i + 1) % 4], n = N[i], s = i % 2 ? h : w, j = k.n;
      k.v(p[0], p[1], p[2], n[0], n[1], n[2], 0, 0); k.v(q[0], q[1], q[2], n[0], n[1], n[2], 0, s);
      k.v(q[0] + D[0], q[1] + D[1], q[2] + D[2], n[0], n[1], n[2], l, s); k.v(p[0] + D[0], p[1] + D[1], p[2] + D[2], n[0], n[1], n[2], l, 0);
      k.idx.push(j, j + 1, j + 2, j, j + 2, j + 3);
    }
    if (caps) { k.poly([c[3], c[2], c[1], c[0]], Z.map((v) => -v)); k.poly(c.map((p) => add(p, D)), Z); }
  }
  rbox(x: number, y: number, z: number, w: number, h: number, d: number, pitch = 0, yaw = 0, r = 0.02, roll = 0) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw), cr = Math.cos(roll), sr = Math.sin(roll);
    const rot = (v: V): V => {
      const x1 = v[0] * cr - v[1] * sr, y1 = v[0] * sr + v[1] * cr, y2 = y1 * cp - v[2] * sp, z2 = y1 * sp + v[2] * cp;
      return this.ax([x1 * cy + z2 * sy, y2, -x1 * sy + z2 * cy]);
    };
    this.cur.block(this.P(x, y, z), rot([1, 0, 0]), rot([0, 1, 0]), rot([0, 0, 1]), w / 2, h / 2, d / 2, this.hi ? r : 0, true);
  }
  tube(a: V, b: V, r: number, seg = 8, r1 = r) { this.cur.tube(this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), r, this.seg(seg), r1); }
  cyl(a: V, b: V, r: number, seg = 12, r1 = r) {
    this.tube(a, b, r, seg, r1);
    this.disc(a, sub(a, b), r, seg); this.disc(b, sub(b, a), r1, seg);
  }
  disc(c: V, dir: V, r: number, seg = 12) {
    const Z = norm(dir), X = norm(cross(Math.abs(Z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], Z)), Y = cross(Z, X), n = this.seg(seg), pts: V[] = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2, p = add(add(c, X, Math.cos(t) * r), Y, Math.sin(t) * r); pts.push(this.P(p[0], p[1], p[2])); }
    this.cur.poly(pts, this.ax(Z));
  }
  post(x: number, y: number, z: number, r: number, h: number, seg = 8) { this.cur.cyl(x, y, z, r, r, h, this.seg(seg)); }
  pipe(pts: V[], r: number, seg = 6) { this.cur.pipe(pts.map((p) => this.P(p[0], p[1], p[2])), r, this.seg(seg)); }
  lathe(x: number, y: number, z: number, o: number[][], seg = 16) { this.cur.lathe(x, y, z, o, this.seg(seg)); }
  turn(o: V, dir: V, outline: number[][], seg = 16) {
    const Z = norm(dir), X = norm(cross(Math.abs(Z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], Z)), Y = cross(Z, X), n = this.seg(seg), k = this.cur;
    let run = 0;
    for (let e = 0; e < outline.length - 1; e++) {
      const [r0, h0] = outline[e], [r1, h1] = outline[e + 1], l = Math.hypot(r1 - r0, h1 - h0);
      if (l < 1e-5) continue;
      const nr = (h1 - h0) / l, nh = -(r1 - r0) / l, i0 = k.n;
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * Math.PI * 2, R = add(add([0, 0, 0], X, Math.cos(t)), Y, Math.sin(t)), N = this.ax(add(add([0, 0, 0], R, nr), Z, nh));
        const a = add(add(o, R, r0), Z, h0), b = add(add(o, R, r1), Z, h1), A = this.P(a[0], a[1], a[2]), B = this.P(b[0], b[1], b[2]);
        k.v(A[0], A[1], A[2], N[0], N[1], N[2], t * Math.max(r0, r1), run); k.v(B[0], B[1], B[2], N[0], N[1], N[2], t * Math.max(r0, r1), run + l);
      }
      for (let i = 0; i < n; i++) { const a = i0 + i * 2; k.idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
      run += l;
    }
  }
  ram(a: V, b: V, r: number) {
    const m = this.m, s = mix(a, b, 0.58);
    this.cyl(a, s, r, 14);
    if (this.hi) { const D = norm(sub(b, a)); this.shade(0.7).cyl(add(s, D, -r * 1.2), add(s, D, r * 0.2), r * 1.15, 14); this.tube(add(a, D, r * 1.5), add(a, D, r * 2.6), r * 1.1, 14); }
    this.mat(metal(C.chrome, 0)).tube(s, b, r * 0.55, 10);
    this.mat(m);
  }
  wall(x0: number, x1: number, y0: number, y1: number, z: number, lo = 1, hi = lo, out = -1) {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
    const k = this.cur, n = this.ax([0, 0, out]), t = this.m[1], a = k.P(x0, y0, z), b = k.P(x1, y0, z), c = k.P(x1, y1, z), d = k.P(x0, y1, z);
    k.shade(t, lo); const i = k.v(a[0], a[1], a[2], n[0], 0, n[2], x0, y0); k.v(b[0], b[1], b[2], n[0], 0, n[2], x1, y0);
    k.shade(t, hi); k.v(c[0], c[1], c[2], n[0], 0, n[2], x1, y1); k.v(d[0], d[1], d[2], n[0], 0, n[2], x0, y1);
    if (out > 0) k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else k.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  stud(x: number, y0: number, y1: number, z: number, w: number, d: number) {
    this.wall(x - w / 2, x + w / 2, y0, y1, z);
    if (!this.hi) return;
    this.shade(0.8);
    for (const s of [-1, 1]) this.quad([x + (s * w) / 2, y0, z], [x + (s * w) / 2, y0, z + d], [x + (s * w) / 2, y1, z + d], [x + (s * w) / 2, y1, z], [s, 0, 0]);
    this.shade(1);
  }
  hang(x0: number, x1: number, y0: number, y1: number, z: number, tint: number, mode = DEBRIS, billow = 0.12) {
    const k = this.net;
    if (!k || x1 - x0 < 0.2) return;
    k.use(mode >> 3, tint, 1, mode & 7);
    const n = this.ax([0, 0, -1]), cols = this.hi ? Math.max(2, Math.round((x1 - x0) / 1.1)) : 1, rows = this.hi ? 2 : 1, i0 = k.n;
    for (let i = 0; i <= cols; i++) for (let j = 0; j <= rows; j++) {
      const t = i / cols, f = j / rows, x = x0 + (x1 - x0) * t, sag = i % 2 ? 1 : 0.25;
      const p = k.P(x, y0 + (y1 - y0) * f, z - billow * sag * Math.sin(f * Math.PI * 0.8 + 0.3));
      k.v(p[0], p[1], p[2], n[0], 0, n[2], x, (y1 - y0) * f);
    }
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const a = i0 + i * (rows + 1) + j, b = a + rows + 1; k.idx.push(a, a + 1, b + 1, a, b + 1, b); }
  }
  pool(c: V, u: V, v: V, toward: V, k = 0.5) {
    const K = this.glow;
    if (!K) return;
    const N = this.ax(toward), i = K.n;
    K.c = [Math.round(128 * k), 255, 255]; K.layer = 31; K.bias = 7;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const q = add(add(c, u, a), v, b), p = K.P(q[0], q[1], q[2]); K.v(p[0], p[1], p[2], N[0], N[1], N[2], a, b); }
    const f = dot(cross(u, v), toward) > 0;
    if (f) K.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else K.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  get glazed() { return this.hi && !!this.glow; }
  pane(pts: V[], toward: V) {
    const K = this.glow!, N = this.ax(toward), i = K.n;
    K.c = [128, 0, 128]; K.layer = 31; K.bias = 7;
    for (const q of pts) { const p = K.P(q[0], q[1], q[2]); K.v(p[0], p[1], p[2], N[0], N[1], N[2], 0, 0); }
    if (dot(cross(sub(pts[1], pts[0]), sub(pts[2], pts[0])), toward) > 0) K.idx.push(i, i + 1, i + 2, i, i + 2, i + 3); else K.idx.push(i, i + 2, i + 1, i, i + 3, i + 2);
  }
  flat(pts: V[], toward: V) {
    const W = pts.map((p) => this.P(p[0], p[1], p[2])), T = this.ax(toward);
    let n = [0, 0, 0];
    for (let i = 0; i < W.length; i++) { const a = W[i], b = W[(i + 1) % W.length]; n = [n[0] + (a[1] - b[1]) * (a[2] + b[2]), n[1] + (a[2] - b[2]) * (a[0] + b[0]), n[2] + (a[0] - b[0]) * (a[1] + b[1])]; }
    this.cur.poly(dot(n, T) < 0 ? W.reverse() : W, norm(T));
  }
  quad(a: V, b: V, c: V, d: V, t: V) { const T = this.ax(t), p = (v: V) => this.P(v[0], v[1], v[2]); this.cur.faceTo(p(a), p(b), p(c), p(d), T[0], T[1], T[2]); }

  prof(o: number[][], x0: number, x1: number, r = 0.03, axis: 'x' | 'z' = 'x') {
    let A = 0;
    for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; A += p[0] * q[1] - q[0] * p[1]; }
    const ring = A < 0 ? [...o].reverse() : o, n = ring.length, k = this.cur;
    const L = (w: number, p: number[]): V => (axis === 'x' ? [w, p[1], p[0]] : [p[0], p[1], w]);
    const E = ring.map((p, i) => { const q = ring[(i + 1) % n], du = q[0] - p[0], dv = q[1] - p[1], l = Math.hypot(du, dv) || 1; return [dv / l, -du / l, l]; });
    const VN = ring.map((_, i) => { const a = E[(i + n - 1) % n], b = E[i], u = a[0] + b[0], v = a[1] + b[1], l = Math.hypot(u, v) || 1; return [u / l, v / l]; });
    const c = this.hi && x1 - x0 > r * 3 ? r : 0;
    const inner = c ? ring.map((p, i) => { const s = Math.min(2, 1 / Math.max(0.4, VN[i][0] * E[i][0] + VN[i][1] * E[i][1])); return [p[0] - VN[i][0] * c * s, p[1] - VN[i][1] * c * s]; }) : ring;
    const vx = (w: number, p: number[], nn: number[], nw: number, u: number, v: number) => { const l = L(w, p), q = this.P(l[0], l[1], l[2]), N = this.ax(norm(L(nw, nn))); return k.v(q[0], q[1], q[2], N[0], N[1], N[2], u, v); };
    let run = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, e = E[i];
      const na = dot([...E[(i + n - 1) % n].slice(0, 2), 0], [e[0], e[1], 0]) > 0.7 ? VN[i] : e, nb = dot([E[j][0], E[j][1], 0], [e[0], e[1], 0]) > 0.7 ? VN[j] : e;
      const strip = (wa: number, ra: number[][], nwa: number, wb: number, rb: number[][], nwb: number, va: number, vb: number) => {
        const s = c && (nwa || nwb) ? 0.7 : 1;
        const a = vx(wa, ra[i], [na[0] * s, na[1] * s], nwa, run, va), b = vx(wa, ra[j], [nb[0] * s, nb[1] * s], nwa, run + e[2], va);
        const cc = vx(wb, rb[j], [nb[0] * s, nb[1] * s], nwb, run + e[2], vb), d = vx(wb, rb[i], [na[0] * s, na[1] * s], nwb, run, vb);
        if (axis === 'x') k.idx.push(a, cc, b, a, d, cc); else k.idx.push(a, b, cc, a, cc, d);
      };
      if (c) strip(x0, inner, -0.7, x0 + c, ring, -0.7, x0, x0 + c);
      strip(x0 + c, ring, 0, x1 - c, ring, 0, x0 + c, x1 - c);
      if (c) strip(x1 - c, ring, 0.7, x1, inner, 0.7, x1 - c, x1);
      run += e[2];
    }
    const tris = capOf(inner);
    for (const s of [-1, 1]) {
      const w = s < 0 ? x0 : x1, i0 = k.n;
      for (const p of inner) vx(w, p, [0, 0], s, p[0], p[1]);
      const flip = (axis === 'x') === (s > 0);
      for (const [a, b, cc] of tris) if (flip) k.idx.push(i0 + a, i0 + cc, i0 + b); else k.idx.push(i0 + a, i0 + b, i0 + cc);
    }
  }
  soft(o: number[][], x0: number, x1: number, r: number, edge = r * 0.6, axis: 'x' | 'z' = 'x') {
    if (!this.hi) return this.prof(o, x0, x1, 0, axis);
    const out: number[][] = [], n = o.length;
    for (let i = 0; i < n; i++) {
      const p = o[(i + n - 1) % n], q = o[i], s = o[(i + 1) % n];
      const l1 = Math.hypot(p[0] - q[0], p[1] - q[1]), l2 = Math.hypot(s[0] - q[0], s[1] - q[1]), d = Math.min(r, l1 * 0.45, l2 * 0.45);
      const a = [q[0] + ((p[0] - q[0]) / l1) * d, q[1] + ((p[1] - q[1]) / l1) * d], b = [q[0] + ((s[0] - q[0]) / l2) * d, q[1] + ((s[1] - q[1]) / l2) * d];
      for (let j = 0; j <= 3; j++) { const t = j / 3, u = 1 - t; out.push([0, 1].map((c) => a[c] * u * u + q[c] * 2 * u * t + b[c] * t * t)); }
    }
    this.prof(out, x0, x1, edge, axis);
  }
  ibeam(a: V, b: V, w: number, h: number, up?: V) {
    if (this.lod) return this.bar(a, b, w, h);
    this.cur.extrude(iBeam(w, h, Math.max(0.02, h * 0.06)), this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), { caps: true, up: up ? this.ax(up) : undefined });
  }

  wheel(x: number, y: number, z: number, R: number, w: number, side: number, rim = C.yellow, lugs = true) {
    const o = [x - (side * w) / 2, y, z], d = [side, 0, 0], ri = R * 0.6;
    this.mat(RUBBER).turn(o, d, this.far ? [[0, w * 0.1], [R, w * 0.1], [R, w * 0.9], [0, w * 0.9]] : [[ri, 0.04 * w], [R * 0.9, 0], [R, w * 0.15], [R, w * 0.85], [R * 0.9, w], [ri, w * 0.96]], 20);
    if (this.far) return;
    this.mat(paint(rim)).turn(o, d, [[ri, w * 0.96], [ri * 0.96, w], [ri * 0.85, w * 0.72], [ri * 0.4, w * 0.78], [ri * 0.3, w * 0.95], [0, w * 0.97]], 16);
    this.fine(() => {
      this.mat(metal(0x777777));
      for (let i = 0; i < 8; i++) { const t = (i / 8) * 6.283, px = o[0] + side * w * 0.8; this.box(px, y + Math.cos(t) * ri * 0.58 - 0.014, z + Math.sin(t) * ri * 0.58, 0.05, 0.028, 0.028, 0); }
      if (!lugs) return;
      this.mat(RUBBER);
      const N = Math.round(R * 34);
      for (let i = 0; i < N; i++) for (const s of [-1, 1]) {
        const t = ((i + (s > 0 ? 0.5 : 0)) / N) * 6.283;
        this.rbox(x + s * w * 0.24, y + Math.cos(t) * R, z + Math.sin(t) * R, w * 0.46, 0.045, 0.07, t, s * 0.35, 0);
      }
    });
  }
  track(x: number, zc: number, len: number, w: number, h: number) {
    const r = h / 2, a = zc - len / 2 + r, b = zc + len / 2 - r, n = this.far ? 3 : 8, o: number[][] = [];
    const link: Mat = ['tinted', 0x5e544b, 0.5], dark: Mat = ['tinted', 0x3a3430, 0.4], FR: Mat = ['tinted', 0x554c44, 0.6];
    const loop = (k: number) => { const q: number[][] = []; for (let i = 0; i <= n; i++) { const t = Math.PI / 2 + (i / n) * Math.PI; q.push([a + Math.cos(t) * r * k, r + Math.sin(t) * r * k]); } for (let i = 0; i <= n; i++) { const t = -Math.PI / 2 + (i / n) * Math.PI; q.push([b + Math.cos(t) * r * k, r + Math.sin(t) * r * k]); } return q; };
    o.push(...loop(this.hi ? 0.86 : 0.96));
    if (!this.hi) this.mat(dark).prof(o, x - w / 2, x + w / 2, 0);
    else {
      this.mat(dark, 0.6).prof(o, x - w * 0.22, x + w * 0.22, 0);
      this.mat(link, 0.8).prof(loop(0.93), x - w / 2 + 0.01, x + w / 2 - 0.01, 0);
    }
    if (this.far) return;
    for (const s of [-1, 1]) {
      const fx = x + s * (w / 2 + 0.01), L = (b - a) / 2 - r * 0.75;
      this.mat(dark, 0.45).prof(loop(0.86), Math.min(fx, fx + s * 0.005), Math.max(fx, fx + s * 0.005), 0);
      this.mat(FR).soft([[zc - L, h * 0.36], [zc + L, h * 0.36], [zc + L - 0.2, h * 0.72], [zc + 0.4, h * 0.68], [zc - 0.3, h * 0.72], [zc - L + 0.25, h * 0.7]], Math.min(fx, fx + s * 0.05), Math.max(fx, fx + s * 0.05), 0.08, 0.015);
      for (const [e, sp] of [[a, 0], [b, 1]]) {
        this.mat(FR, sp ? 0.9 : 1.1).turn([fx, r, e], [s, 0, 0], [[r * 0.74, 0], [r * 0.72, 0.03], [r * 0.55, 0.04], [r * 0.5, 0.08], [r * 0.28, 0.1], [0, 0.11]], 20);
        this.fine(() => {
          this.mat(link, 1.2);
          for (let i = 0; i < 10; i++) { const t = (i / 10) * 6.283, y = r + Math.cos(t) * r * 0.39, z = e + Math.sin(t) * r * 0.39; this.cyl([fx + s * 0.08, y, z], [fx + s * 0.12, y, z], 0.018, 6); }
          if (sp) for (let i = 0; i < 14; i++) { const t = (i / 14) * 6.283; this.rbox(fx + s * 0.01, r + Math.cos(t) * r * 0.78, e + Math.sin(t) * r * 0.78, 0.05, 0.1, 0.07, t, 0, 0); }
        });
      }
      const m = Math.floor((2 * L) / 0.4);
      for (let i = 0; i <= m; i++) { const z = zc - L + 0.1 + (i * (2 * L - 0.2)) / m; if (this.hi || i % 2 === 0) this.mat(link, 1.1).turn([fx, h * 0.25, z], [s, 0, 0], [[0.1, 0], [0.1, 0.05], [0.05, 0.07], [0, 0.07]], 10); }
      for (const z of [zc - 0.8, zc + 0.8]) this.mat(link).turn([fx, h * 0.78, z], [s, 0, 0], [[0.08, 0], [0.08, 0.05], [0, 0.06]], 10);
    }
    const per = 2 * (b - a) + 2 * Math.PI * r, N = Math.round(per / 0.19);
    const shoes = () => {
      for (let i = 0; i < N; i++) {
        let s = (i / N) * per - (b - a), z: number, y: number, t: number;
        if (s < 0) continue;
        if (s < Math.PI * r) { t = -Math.PI / 2 + s / r; z = b + Math.cos(t) * r * 0.95; y = r + Math.sin(t) * r * 0.95; }
        else if ((s -= Math.PI * r) < b - a) { z = b - s; y = h - r * 0.05; t = Math.PI / 2; }
        else { s -= b - a; t = Math.PI / 2 + s / r; z = a + Math.cos(t) * r * 0.95; y = r + Math.sin(t) * r * 0.95; }
        this.mat(link, 0.9 + ((i * 7) % 5) * 0.08).rbox(x, y, z, w + 0.01, 0.07, 0.05, Math.PI / 2 - t, 0, 0);
      }
    };
    if (this.hi) { if (this.f) this.fine(shoes); else shoes(); }
  }
  sub(x: number, y: number, z: number, yaw: number, fn: () => void) {
    const k = this.k, s = [k.ox, k.oy, k.oz, Math.atan2(k.sn, k.cs)], p = k.P(x, y, z);
    this.frame(p[0], p[1], p[2], s[3] + yaw); fn(); this.frame(s[0], s[1], s[2], s[3]);
  }
}

export function occlude(k: Kit, reach = 0.9, floor = 0.55) {
  const mud = [26, 18, 12];
  for (let i = 0; i < k.n; i++) {
    const y = k.pos[i * 3 + 1], ny = k.nor[i * 3 + 1] / 127, up = Math.min(1, Math.max(0, y / reach));
    const s = (floor + (1 - floor) * up) * (ny < -0.5 ? 0.7 : 1), dust = (1 - up) * 0.45;
    for (let j = 0; j < 3; j++) k.col[i * 4 + j] = k.col[i * 4 + j] * s * (1 - dust) + mud[j] * dust;
  }
}

export interface Template { body: Kit; fine: Kit | null; glass: Kit | null }
const cache = new WeakMap<Terrain, Map<string, Template>>();
afterDrawing<{ M: { t: Terrain } }>((p) => cache.delete(p.M.t));
export function template(t: Terrain, key: string, lod: number, build: (m: Mdl) => void): Template {
  let c = cache.get(t); if (!c) cache.set(t, (c = new Map()));
  const id = `${key}/${lod}`;
  let v = c.get(id);
  if (!v) {
    const body = new Kit(t), fine = lod === 0 ? new Kit(t) : null;
    const m = new Mdl(body, fine, lod);
    if (fine) m.glow = new Kit(t);
    build(m);
    occlude(body); if (fine) occlude(fine);
    c.set(id, (v = { body, fine, glass: m.glow?.n ? m.glow : null }));
  }
  return v;
}
