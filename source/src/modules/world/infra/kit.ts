import { ShapeUtils, Vector2 } from 'three';
import { Mesh } from '../mesh.ts';
import type { Terrain } from '../terrain.ts';
import { SHARED } from './layers.ts';

export type V = number[];

const INDEX = new Map<string, number>(SHARED.map((l, i) => [l.id, i]));
export function registerLayer(id: string) { if (!INDEX.has(id)) INDEX.set(id, INDEX.size); }

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V): V => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

export class Kit extends Mesh {
  u0 = 0; v0 = 0;
  constructor(t: Terrain) { super(t); }

  paint(id: string, tint = 0xffffff, k = 1, wear = 0.3) {
    this.use(INDEX.get(id) ?? INDEX.get('tinted')!, tint, k, Math.round(Math.max(0, Math.min(1, wear)) * 7));
    return this;
  }

  override v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) {
    this.pos.push(x, y, z); this.nor.push(Math.round(nx * 127), Math.round(ny * 127), Math.round(nz * 127)); this.uv.push(u + this.u0, w + this.v0);
    this.col.push(this.c[0], this.c[1], this.c[2], this.layer * 8 + this.bias);
    return this.pos.length / 3 - 1;
  }
  shade(tint: number, k: number) { return this.use(this.layer, tint, k, this.bias); }

  override face(a: V, b: V, c: V, d: V, uv?: number[]) {
    if (uv) return super.face(a, b, c, d, uv);
    const U = sub(b, a), W = sub(d, a), n = cross(U, W), l = len(n);
    if (l < 1e-9) return;
    this.poly([a, b, c, d], [n[0] / l, n[1] / l, n[2] / l]);
  }
  override faceTo(a: V, b: V, c: V, d: V, tx: number, ty: number, tz: number) {
    const n = cross(sub(c, a), sub(d, b)), s = n[0] * tx + n[1] * ty + n[2] * tz;
    if (Math.abs(s) < 1e-10) return;
    if (s > 0) this.poly([a, b, c, d], norm(n)); else this.poly([a, d, c, b], norm([-n[0], -n[1], -n[2]]));
  }
  poly(p: V[], n?: V) {
    if (p.length < 3) return;
    if (!n) {
      n = cross(sub(p[1], p[0]), sub(p[2], p[0]));
      if (len(n) < 1e-10 && p.length > 3) n = cross(sub(p[2], p[0]), sub(p[3], p[0]));
      if (len(n) < 1e-10) return;
      n = norm(n);
    }
    const t = Math.abs(n[1]) > 0.8 ? [1, 0, 0] : norm(cross([0, 1, 0], n)), s = Math.abs(n[1]) > 0.8 ? [0, 0, -1] : norm(cross(n, t));
    const i0 = this.n;
    for (const q of p) this.v(q[0], q[1], q[2], n[0], n[1], n[2], dot(q, t), dot(q, s));
    for (let i = 1; i < p.length - 1; i++) this.idx.push(i0, i0 + i, i0 + i + 1);
  }
  tri(a: V, b: V, c: V, toward: V) {
    const n = cross(sub(b, a), sub(c, a));
    if (len(n) < 1e-10) return;
    if (dot(n, toward) >= 0) this.poly([a, b, c], norm(n)); else this.poly([a, c, b], norm([-n[0], -n[1], -n[2]]));
  }

  chamfer = 0;
  override box(x: number, y: number, z: number, w: number, h: number, d: number, bottom = false) {
    if (this.chamfer > 0 && Math.min(w, h, d) > this.chamfer * 4) return this.bevel(x, y, z, w, h, d, this.chamfer, bottom);
    super.box(x, y, z, w, h, d, bottom);
  }
  bevel(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.03, bottom = true) {
    const c = this.P(x, y + h / 2, z);
    this.block(c, [this.cs, 0, -this.sn], [0, 1, 0], [this.sn, 0, this.cs], w / 2, h / 2, d / 2, r, bottom);
  }
  block(c: V, X: V, Y: V, Z: V, hx: number, hy: number, hz: number, r = 0, bottom = true) {
    const A = [X, Y, Z], H = [hx, hy, hz];
    r = Math.min(r, hx * 0.45, hy * 0.45, hz * 0.45);
    const pt = (s: V, ax: number) => {
      const o = [c[0], c[1], c[2]];
      for (let k = 0; k < 3; k++) { const e = s[k] * (k === ax ? H[k] : H[k] - r); o[0] += A[k][0] * e; o[1] += A[k][1] * e; o[2] += A[k][2] * e; }
      return o;
    };
    const dir = (s: V) => [0, 1, 2].map((i) => X[i] * s[0] + Y[i] * s[1] + Z[i] * s[2]);
    for (let ax = 0; ax < 3; ax++) for (const g of [-1, 1]) {
      if (ax === 1 && g < 0 && !bottom) continue;
      const u = (ax + 1) % 3, w = (ax + 2) % 3, q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => { const s = [0, 0, 0]; s[ax] = g; s[u] = i; s[w] = j; return pt(s, ax); });
      const n = A[ax].map((e) => e * g);
      this.faceTo(q[0], q[1], q[2], q[3], n[0], n[1], n[2]);
    }
    if (r <= 0) return;
    for (let ax = 0; ax < 3; ax++) for (const i of [-1, 1]) for (const j of [-1, 1]) {
      const u = (ax + 1) % 3, w = (ax + 2) % 3, s0 = [0, 0, 0], s1 = [0, 0, 0], s = [0, 0, 0];
      s0[ax] = -1; s1[ax] = 1; s0[u] = s1[u] = s[u] = i; s0[w] = s1[w] = s[w] = j;
      if (!bottom && s[1] < 0) continue;
      const n = dir(s);
      this.faceTo(pt(s0, u), pt(s1, u), pt(s1, w), pt(s0, w), n[0], n[1], n[2]);
    }
    for (const i of [-1, 1]) for (const j of bottom ? [-1, 1] : [1]) for (const k of [-1, 1]) this.tri(pt([i, j, k], 0), pt([i, j, k], 1), pt([i, j, k], 2), dir([i, j, k]));
  }

  beam(a: V, b: V, w: number, h = w, r = 0) { this.strut(this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), w, h, r); }
  strut(a: V, b: V, w: number, h = w, r = 0, up: V = [0, 1, 0]) {
    const D = sub(b, a), l = len(D);
    if (l < 1e-5) return;
    const Z = [D[0] / l, D[1] / l, D[2] / l];
    let X = cross(up, Z);
    X = norm(len(X) < 1e-4 ? cross([1, 0, 0], Z) : X);
    this.block(add(a, D, 0.5), X, cross(Z, X), Z, w / 2, h / 2, l / 2, r);
  }

  extrude(outline: number[][], a: V, b: V, o: { caps?: boolean; smooth?: boolean; up?: V; scale?: number } = {}) {
    this.sweep(outline, [a, b], o);
  }
  sweep(outline: number[][], path: V[], o: { caps?: boolean; smooth?: boolean; up?: V; open?: boolean; scale?: number } = {}) {
    const m = path.length, k = outline.length;
    if (m < 2 || k < 2) return;
    let turn = 0;
    for (let i = 0; i < k; i++) { const p = outline[i], q = outline[(i + 1) % k]; turn += p[0] * q[1] - q[0] * p[1]; }
    const ring = turn < 0 && !o.open ? [...outline].reverse() : outline, sc = o.scale ?? 1;
    const pts = o.open ? ring : [...ring, ring[0]], around = [0];
    for (let i = 1; i < pts.length; i++) around.push(around[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]) * sc);
    const edgeN = pts.slice(1).map((q, i) => { const dx = q[0] - pts[i][0], dy = q[1] - pts[i][1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; });
    let along = 0, prev: number[] = [], prevX: V | null = null;
    const frames = path.map((p, i) => {
      const Z = norm(sub(path[Math.min(m - 1, i + 1)], path[Math.max(0, i - 1)]));
      let X = prevX ? add(prevX, Z, -dot(prevX, Z)) : cross(o.up ?? [0, 1, 0], Z);
      if (len(X) < 1e-3) X = cross(Math.abs(Z[0]) < 0.9 ? [1, 0, 0] : [0, 0, 1], Z);
      X = norm(X);
      prevX = !o.smooth && Math.abs(Z[1]) < 0.95 ? null : X;
      return { p, X, Y: cross(Z, X), Z };
    });
    for (let i = 0; i < m; i++) {
      const { p, X, Y, Z } = frames[i];
      if (i) along += len(sub(p, path[i - 1]));
      const at = (q: number[]) => [0, 1, 2].map((c) => p[c] + (X[c] * q[0] + Y[c] * q[1]) * sc);
      const vn = (q: number[], e: number[], u: number) => { const w = at(q); return this.v(w[0], w[1], w[2], X[0] * e[0] + Y[0] * e[1], X[1] * e[0] + Y[1] * e[1], X[2] * e[0] + Y[2] * e[1], along, u); };
      const row: number[] = [];
      if (o.smooth) {
        const E = edgeN.length;
        pts.forEach((q, j) => {
          const s = j === 0 ? (o.open ? edgeN[0] : edgeN[E - 1]) : edgeN[j - 1], t = j === E ? (o.open ? edgeN[E - 1] : edgeN[0]) : edgeN[j];
          const x = s[0] + t[0], y = s[1] + t[1], l = Math.hypot(x, y) || 1;
          row.push(vn(q, [x / l, y / l], around[j]));
        });
        if (i) for (let j = 0; j < E; j++) this.idx.push(prev[j], prev[j + 1], row[j + 1], prev[j], row[j + 1], row[j]);
      } else {
        edgeN.forEach((e, j) => row.push(vn(pts[j], e, around[j]), vn(pts[j + 1], e, around[j + 1])));
        if (i) for (let j = 0; j < row.length; j += 2) this.idx.push(prev[j], prev[j + 1], row[j + 1], prev[j], row[j + 1], row[j]);
      }
      prev = row;
      if (o.caps && !o.open && (i === 0 || i === m - 1)) {
        const ringPts = ring.map(at), flip = i === 0, s = flip ? -1 : 1, n = [Z[0] * s, Z[1] * s, Z[2] * s], i0 = this.n;
        ringPts.forEach((w, j) => this.v(w[0], w[1], w[2], n[0], n[1], n[2], ring[j][0], ring[j][1]));
        for (const [q0, q1, q2] of capOf(ring)) if (flip) this.idx.push(i0 + q0, i0 + q2, i0 + q1); else this.idx.push(i0 + q0, i0 + q1, i0 + q2);
      }
    }
  }

  override tube(a: V, b: V, r: number, seg = 8, r1 = r) {
    const D = sub(b, a), l = len(D);
    if (l < 1e-6) return;
    const Z = [D[0] / l, D[1] / l, D[2] / l], X = norm(cross(Math.abs(Z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], Z)), Y = cross(Z, X), i0 = this.n;
    for (let k = 0; k <= seg; k++) {
      const an = (k / seg) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), nx = X[0] * ca + Y[0] * sa, ny = X[1] * ca + Y[1] * sa, nz = X[2] * ca + Y[2] * sa;
      this.v(a[0] + nx * r, a[1] + ny * r, a[2] + nz * r, nx, ny, nz, 0, an * r);
      this.v(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz, l, an * r);
    }
    for (let k = 0; k < seg; k++) { const i = i0 + k * 2; this.idx.push(i, i + 2, i + 3, i, i + 3, i + 1); }
  }
  override rod(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, seg = 8) { this.tube(this.P(x0, y0, z0), this.P(x1, y1, z1), r, seg); }
  pipe(path: V[], r: number, seg = 8, caps = false) {
    this.sweep(Array.from({ length: seg }, (_, i) => [Math.cos((i / seg) * 2 * Math.PI) * r, Math.sin((i / seg) * 2 * Math.PI) * r]), path, { smooth: true, caps });
  }

  lathe(x: number, y: number, z: number, outline: number[][], seg = 16) {
    const E: number[][] = [];
    for (let i = 0; i < outline.length - 1; i++) { const dr = outline[i + 1][0] - outline[i][0], dy = outline[i + 1][1] - outline[i][1], l = Math.hypot(dr, dy); E.push(l < 1e-6 ? [0, 0, 0] : [dy / l, -dr / l, l]); }
    const blend = (a: number[], b?: number[]) => {
      if (!b || !b[2] || a[0] * b[0] + a[1] * b[1] < 0.7) return a;
      const p = a[0] + b[0], q = a[1] + b[1], l = Math.hypot(p, q); return [p / l, q / l];
    };
    let run = 0, rMax = 0.05;
    for (const o of outline) rMax = Math.max(rMax, o[0]);
    E.forEach((e, i) => {
      if (!e[2]) return;
      const n0 = blend(e, E[i - 1]), n1 = blend(e, E[i + 1]), i0 = this.n;
      for (let k = 0; k <= seg; k++) {
        const an = (k / seg) * Math.PI * 2, ca = Math.cos(an), sa = Math.sin(an), nx = ca * this.cs + sa * this.sn, nz = -ca * this.sn + sa * this.cs;
        [[outline[i], n0, run], [outline[i + 1], n1, run + e[2]]].forEach(([o, n, w]) => {
          const q = o as number[], f = n as number[], p = this.P(x + ca * q[0], y + q[1], z + sa * q[0]);
          this.v(p[0], p[1], p[2], nx * f[0], f[1], nz * f[0], an * rMax, w as number);
        });
      }
      for (let k = 0; k < seg; k++) { const a = i0 + k * 2; this.idx.push(a, a + 1, a + 3, a, a + 3, a + 2); }
      run += e[2];
    });
  }
  stamp(s: Kit, x: number, y: number, z: number, yaw = 0, scale = 1, k = 1) {
    const c = Math.cos(yaw), n = Math.sin(yaw), i0 = this.n;
    for (let i = 0; i < s.n; i++) {
      const a = i * 3, px = s.pos[a] * scale, pz = s.pos[a + 2] * scale;
      this.pos.push(x + px * c + pz * n, y + s.pos[a + 1] * scale, z - px * n + pz * c);
      this.nor.push(Math.round(s.nor[a] * c + s.nor[a + 2] * n), s.nor[a + 1], Math.round(s.nor[a + 2] * c - s.nor[a] * n));
      this.uv.push(s.uv[i * 2] + this.u0, s.uv[i * 2 + 1] + this.v0);
      for (let j = 0; j < 3; j++) this.col.push(Math.min(255, s.col[i * 4 + j] * k));
      this.col.push(s.col[i * 4 + 3]);
    }
    for (const i of s.idx) this.idx.push(i0 + i);
  }
}

export const iBeam = (w: number, h: number, tf = h * 0.06, tw = tf * 0.65): number[][] => {
  const a = w / 2, b = h / 2, t = tw / 2;
  return [[-a, -b], [a, -b], [a, tf - b], [t, tf - b], [t, b - tf], [a, b - tf], [a, b], [-a, b], [-a, b - tf], [-t, b - tf], [-t, tf - b], [-a, tf - b]];
};

export const catenary = (a: V, b: V, sag: number, n = 12): V[] =>
  Array.from({ length: n + 1 }, (_, i) => { const u = i / n; return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * sag * u * (1 - u), a[2] + (b[2] - a[2]) * u]; });

export function capOf(p: number[][]): number[][] {
  const v = p.map((q) => new Vector2(q[0], q[1]));
  return ShapeUtils.triangulateShape([...v], []).map(([a, b, c]) => ((p[b][0] - p[a][0]) * (p[c][1] - p[a][1]) - (p[b][1] - p[a][1]) * (p[c][0] - p[a][0]) > 0 ? [a, b, c] : [a, c, b]));
}
