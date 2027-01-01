

import { JOINT, joints } from '../realism/brickwork-kit.ts';
import { mixc, type Edge, type MeshBuf, type Surf } from './_api.ts';
import { toned } from './_631-e-green-st-stone.ts';

type V2 = [number, number];
type Fn = number | ((t: number) => number);
const PI = Math.PI;
const val = (f: Fn, t: number) => (typeof f === 'number' ? f : f(t));
const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const path = (n: number, f: (t: number) => V2): V2[] => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const bow = (t: number) => Math.sin(PI * sat(t));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const RIB = 0.064, CUTS = joints(JOINT.stone, RIB);

function spline(c: V2[], per = 3): V2[] {
  const out: V2[] = [], n = c.length;
  for (let i = 0; i + 1 < n; i++) {
    const p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(n - 1, i + 2)];
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const f = (q: number) => 0.5 * (2 * p1[q] + (p2[q] - p0[q]) * t + (2 * p0[q] - 5 * p1[q] + 4 * p2[q] - p3[q]) * t2 + (3 * p1[q] - p0[q] - 3 * p2[q] + p3[q]) * t3);
      out.push([f(0), f(1)]);
    }
  }
  out.push(c[n - 1]);
  return out;
}

type Sec = number[][];
const CORD: Sec = [[1, 0, 1.1, 0.7], [0, 1, 0, 1], [-1, 0, -1.1, 0.7]];
const ROUND: Sec = [[1, 0, 1.4, 0.62], [0.55, 0.9, 0.5, 1], [-0.55, 0.9, -0.5, 1], [-1, 0, -1.4, 0.62]];
const STRAP: Sec = [[1, 0, 1.5, 0.6], [0.72, 1, 0.15, 1], [-0.72, 1, -0.15, 1], [-1, 0, -1.5, 0.6]];

interface Cut { n?: number; across?: number; skew?: number }

const S = 10;

class Work {
  v: number[] = []; idx: number[] = [];
  q: number; rich: boolean; flip = 1;
  ground = 0.92;
  constructor(q: number) { this.q = q; this.rich = q > 0; }
  n(full: number, plain: number, light = Math.max(plain, Math.round(full * 0.65))) { return this.q > 1 ? full : this.q ? light : plain; }
  both(f: () => void) { this.flip = 1; f(); this.flip = -1; f(); this.flip = 1; }
  vert(x: number, y: number, z: number, nx: number, ny: number, nz: number, ao: number, u = NaN, w = 0) {
    const l = Math.hypot(nx, ny, nz) || 1, cut = u === u && this.rich;
    this.v.push(x * this.flip, y, z, (nx * this.flip) / l, ny / l, nz / l, sat(ao), cut ? u * RIB + 8 : 0, w, cut ? 1 : 0);
    return this.v.length / S - 1;
  }
  tri(a: number, b: number, c: number) {
    const V = this.v, A = a * S, B = b * S, C = c * S;
    const cr = (V[B] - V[A]) * (V[C + 1] - V[A + 1]) - (V[B + 1] - V[A + 1]) * (V[C] - V[A]);
    if (Math.abs(cr) < 1e-10) return;
    if (cr > 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  sweep(pts: V2[], w: Fn, h: Fn, z: Fn = 0, sec: Sec = CORD, cut?: Cut, dim = 1, shadow = 0) {
    const n = pts.length, m = sec.length, run = [0];
    for (let i = 1; i < n; i++) run.push(run[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const len = run[n - 1] || 1;
    let prev = 0, sh = -1;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l, t = i / (n - 1), W = val(w, t), H = val(h, t), Z = val(z, t);
      const ta = Math.max(0, i - 1) / (n - 1), tb = Math.min(n - 1, i + 1) / (n - 1);
      const slope = Math.max(-1, Math.min(1, (val(h, tb) + val(z, tb) - val(h, ta) - val(z, ta)) / l));
      const row = this.v.length / S, along = run[i] / len;
      for (const [c, k, lean, ao] of sec) {
        const u = !cut ? NaN : cut.across ? (c * 0.5 + 0.5) * cut.across : along * cut.n! + (cut.skew ?? 0) * Math.abs(c);
        this.vert(pts[i][0] - uy * c * W, pts[i][1] + ux * c * W, Z + k * H, -uy * lean - ux * slope * k, ux * lean - uy * slope * k, 1, ao * dim, u, cut?.across ? run[i] : c * W);
      }
      if (i) for (let j = 0; j + 1 < m; j++) this.quad(prev + j, prev + j + 1, row + j + 1, row + j);
      prev = row;
      if (shadow && this.rich) {
        const side = ux > 0 ? -1 : 1, ex = pts[i][0] - uy * side * W * 0.8, ey = pts[i][1] + ux * side * W * 0.8;
        const d = shadow * Math.min(1, H * 40 + 0.3) * (0.4 + 0.6 * Math.abs(ux));
        const p = this.vert(ex, ey, Z + 0.0015, 0, 0, 1, 0.25), q = this.vert(ex - uy * side * d * 0.5, ey + ux * side * d * 0.5 - d * 0.7, Z + 0.0015, 0, 0, 1, this.ground);
        if (sh >= 0) this.quad(sh, sh + 1, q, p);
        sh = p;
      }
    }
  }

  turned(x: number, y: number, rx: number, ry: number, prof: number[][], n: number, z = 0, rot = 0, ribs = 0, crease = false) {
    const m = ribs ? n + 1 : n, at = (r: number, j: number) => r + (j % m);
    const ring = (i: number, j0: number, j1: number) => {
      const [r, h, ao] = prof[i], a = prof[j0], b = prof[j1], out = b[1] - a[1], fwd = Math.max(0.003, (a[0] - b[0]) * rx);
      const row = this.v.length / S;
      for (let j = 0; j < m; j++) {
        const t = rot + (j / n) * 2 * PI, c = Math.cos(t), s = Math.sin(t);
        this.vert(x + c * rx * r, y + s * ry * r, z + h, c * out, s * out, fwd, ao, ribs ? (j / n) * ribs : NaN, r * rx);
      }
      return row;
    };
    let prev = crease ? 0 : ring(0, 0, 1);
    for (let i = 1; i < prof.length; i++) {
      if (crease) prev = ring(i - 1, i - 1, i);
      if (prof[i][0] === 0) { const c = this.vert(x, y, z + prof[i][1], 0, 0, 1, prof[i][2]); for (let j = 0; j < n; j++) this.tri(prev + j, at(prev, j + 1), c); return; }
      const row = ring(i, i - 1, crease ? i : Math.min(prof.length - 1, i + 1));
      for (let j = 0; j < n; j++) this.quad(prev + j, at(prev, j + 1), at(row, j + 1), row + j);
      prev = row;
    }
  }
  boss(x: number, y: number, r: number, h: number, z = 0, ry = r, n = 8) {
    if (this.q > 1 && n > 6) this.turned(x, y, r, ry, [[1, 0, 0.55], [0.7, h * 0.8, 1], [0, h, 1]], n, z);
    else this.turned(x, y, r, ry, [[1, 0, 0.55], [0, h, 1]], this.n(n, 5), z);
  }
  halo(x: number, y: number, rx: number, ry: number, d: number, n = 8, z = 0) {
    if (!this.rich) return;
    const r0 = this.v.length / S;
    for (let j = 0; j <= n; j++) {
      const t = PI * 0.85 + (j / n) * PI * 1.3, c = Math.cos(t), s = Math.sin(t), k = d * bow(j / n);
      this.vert(x + c * rx * 0.9, y + s * ry * 0.9, z + 0.0015, 0, 0, 1, 0.25);
      this.vert(x + c * (rx + k), y + s * (ry + k) - k * 0.4, z + 0.0015, 0, 0, 1, this.ground);
      if (j) this.quad(r0 + 2 * j - 2, r0 + 2 * j - 1, r0 + 2 * j + 1, r0 + 2 * j);
    }
  }

  chip(x: number, y: number, a: number, len: number, w: number, z0: number, z1: number, dim = 1, bend = 0) {
    const c = Math.cos(a), s = Math.sin(a), V = (u: number, v: number, z: number, nu: number, nv: number, ao: number) => {
      v += bend * len * (u / len) ** 2;
      return this.vert(x + c * u - s * v, y + s * u + c * v, z, c * nu - s * nv, s * nu + c * nv, 1, ao * dim);
    };
    const root = V(0, 0, z0, -0.5, 0, 0.55), mid = V(len * 0.6, 0, z1, 0.15, 0, 1), tip = V(len, 0, z0 + (z1 - z0) * 0.35, 1, 0, 0.8);
    const l = V(len * 0.62, w, z0 + (z1 - z0) * 0.2, 0.1, 1.1, 0.7), r = V(len * 0.62, -w, z0 + (z1 - z0) * 0.2, 0.1, -1.1, 0.7);
    this.tri(root, r, mid); this.tri(r, tip, mid); this.tri(tip, l, mid); this.tri(l, root, mid);
  }

  acanthus(x: number, y: number, a: number, len: number, w: number, h: number, bend = 0, lobes = 3, z = 0) {
    if (!this.rich) { this.chip(x, y, a + bend / 2, len, w, z, z + h); return; }
    const n = lobes * 2, P: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, q = a + bend * t;
      P.push([x, y, Math.cos(q), Math.sin(q)]);
      const q2 = a + bend * (t + 0.5 / n); x += (Math.cos(q2) * len) / n; y += (Math.sin(q2) * len) / n;
    }
    const env = (t: number) => w * (0.5 + 0.5 * bow(0.1 + 0.8 * t)) * (t > 0.75 ? Math.max(0.15, 1 - (t - 0.75) * 3.4) : 1);
    const H = (t: number) => h * (0.6 + 0.4 * bow(0.2 + 0.7 * t));
    for (const q of [-1, 1]) {
      let pm = 0, pe = 0;
      for (let i = 0; i <= n; i++) {
        const t = i / n, [px, py, c, s] = P[i], lobe = i % 2 === 1, W = env(t) * (lobe ? 1.15 : 0.7), lead = lobe ? (len / n) * 0.8 : 0;
        const nx = -s * q, ny = c * q;
        const mid = this.vert(px, py, z + H(t), nx * 0.45, ny * 0.45, 1, 1);
        const edge = this.vert(px + nx * W + c * lead, py + ny * W + s * lead, z + H(t) * (lobe ? 0.45 : 0.1), nx * 0.8 + c * 0.25, ny * 0.8 + s * 0.25, 1, lobe ? 0.85 : 0.5);
        if (i) this.quad(pm, pe, edge, mid);
        pm = mid; pe = edge;
      }
    }
  }

  leaf(x: number, y: number, a: number, len: number, w: number, h: number, bend = 0, z = 0, n = 3) {
    if (!this.rich) { this.chip(x, y, a + bend / 2, len, w * 1.1, z, z + h); return; }
    n = this.n(n, 2, Math.min(n, 3));
    const P: number[][] = [];
    for (let i = 0; i <= n; i++) {
      const q = a + (bend * i) / n; P.push([x, y, Math.cos(q), Math.sin(q)]);
      const q2 = a + (bend * (i + 0.5)) / n; x += (Math.cos(q2) * len) / n; y += (Math.sin(q2) * len) / n;
    }
    for (const q of [-1, 1]) {
      let pm = 0, pe = 0;
      for (let i = 0; i <= n; i++) {
        const t = i / n, [px, py, c, s] = P[i], W = w * Math.max(0.08, bow(0.15 + 0.85 * t ** 0.8) ** 0.7), nx = -s * q, ny = c * q;
        const mid = this.vert(px, py, z + h * (0.6 + 0.4 * bow(0.2 + 0.7 * t)), nx * 0.55, ny * 0.55, 1, 1);
        const edge = this.vert(px + nx * W, py + ny * W, z, nx * 0.9, ny * 0.9, 1, 0.7);
        if (i) this.quad(pm, pe, edge, mid);
        pm = mid; pe = edge;
      }
    }
  }

  scroll(x: number, y: number, r: number, a0: number, turn: number, h: number, lead: V2[] = [], z = 0, band = 0.24) {
    const n = this.n(Math.round(Math.abs(turn) * 1.25), 3, 6);
    const sp = path(n, (t) => { const a = a0 + turn * t, q = r * (0.82 - 0.6 * t); return [x + Math.cos(a) * q, y + Math.sin(a) * q]; });
    const head = lead.length ? spline([...lead, sp[0]], this.n(2, 1, 1)).slice(0, -1) : [];
    const pts = [...head, ...sp], k0 = head.length / (pts.length - 1);
    if (this.rich) this.turned(x, y, r * 0.8, r * 0.8, [[1, 0, 0.5], [0, h * 0.35, 0.45]], 6, z);
    this.sweep(pts, (t) => r * (t < k0 ? band : band * (1 - 0.4 * ((t - k0) / (1 - k0)))), (t) => h * (0.85 + 0.25 * t), z, this.q > 1 && r > 0.06 ? ROUND : CORD);
    if (this.rich) this.turned(x, y, r * 0.28, r * 0.28, [[1, h * 0.6, 0.55], [0, h * 1.35, 1]], 5, z);
  }

  flower(x: number, y: number, r: number, h: number, petals = 6, z = 0, rot = 0) {
    if (!this.rich) { this.boss(x, y, r, h, z); return; }
    const da = PI / petals;
    for (let p = 0; p < petals; p++) {
      const a = rot + p * 2 * da;
      const V = (k: number, o: number, hh: number, rad: number, tan: number, ao: number) => {
        const c = Math.cos(a + o * da), s = Math.sin(a + o * da);
        return this.vert(x + c * r * k, y + s * r * k, z + hh * h, c * rad - s * tan, s * rad + c * tan, 1, ao);
      };
      const root = V(0.2, 0, 0.5, -0.3, 0, 0.55), l = V(0.75, 0.95, 0.55, 0.2, 0.9, 0.7), rr = V(0.75, -0.95, 0.55, 0.2, -0.9, 0.7), tip = V(1.05, 0, 0.2, 1.1, 0, 0.8);
      if (this.q > 1) { const mid = V(0.65, 0, 1, 0, 0, 1); this.tri(root, rr, mid); this.tri(rr, tip, mid); this.tri(tip, l, mid); this.tri(l, root, mid); }
      else this.quad(root, rr, tip, l);
    }
    this.turned(x, y, r * 0.36, r * 0.36, [[1, h * 0.6, 0.5], [0, h * 1.4, 1]], 5, z);
  }

  ribbon(c: V2[], w: number, h: number, waves = 1.5, z = 0) {
    const pts = spline(c, this.n(3, 1, 2)), n = pts.length;
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / l, uy = (b[1] - a[1]) / l;
      const t = i / (n - 1), ph = t * waves * 2 * PI, tw = Math.sin(ph), W = w * (0.7 + 0.35 * Math.abs(Math.cos(ph))), row = this.v.length / S;
      for (const k of [1, 0, -1]) {
        const back = i === n - 1 && !k ? -w : 0, lean = tw * 0.9 + k * 0.5;
        this.vert(pts[i][0] - uy * k * W + ux * back, pts[i][1] + ux * k * W + uy * back, z + h * (k ? 0.35 + 0.3 * tw * k : 0.9), -uy * lean, ux * lean, 1, k ? 0.7 + 0.2 * tw * k : 0.85 + 0.15 * Math.cos(ph));
      }
      if (i) { this.quad(prev, prev + 1, row + 1, row); this.quad(prev + 1, prev + 2, row + 2, row + 1); }
      prev = row;
    }
  }

  garland(P: (t: number) => V2, r: number, h: number, rows: number, shadow = 0.02) {
    const fat = (t: number) => 0.3 + 0.7 * bow(t) ** 0.75;
    if (!this.rich) { this.sweep(path(6, P), (t) => r * fat(t), (t) => h * fat(t)); return; }
    this.sweep(path(this.n(12, 6, 8), P), (t) => r * fat(t), (t) => h * fat(t) * 0.85, 0, this.q > 1 ? ROUND : CORD, this.q > 1 ? undefined : { n: rows * 2, skew: -0.8 }, this.q > 1 ? 0.82 : 1, shadow);
    if (this.q < 2) return;
    let len = 0;
    for (let i = 0; i < 10; i++) { const a = P(i / 10), b = P(i / 10 + 0.1); len += Math.hypot(b[0] - a[0], b[1] - a[1]); }
    const pitch = (len * 0.9) / rows;
    for (let i = 0; i < rows; i++) {
      const t = 0.05 + (0.9 * (i + 0.5)) / rows, back = t > 0.5, k = fat(t), [x, y] = P(t), [x2, y2] = P(back ? t - 0.01 : t + 0.01);
      const d = Math.atan2(y2 - y, x2 - x), c = Math.cos(d), s = Math.sin(d), R = r * k, H = h * k, L = Math.min(pitch * 1.9, R * 2.4);
      const at = (o: number, sp: number, a: number, w: number, z0: number, z1: number) => this.chip(x - c * L * o - s * R * sp, y - s * L * o + c * R * sp, d + a, L, R * w, H * z0, H * z1);
      if (i % 2) { at(0.6, 0.38, 0.18, 0.58, 0.55, 1.05); at(0.6, -0.38, -0.18, 0.58, 0.55, 1.05); }
      else { at(0.55, 0, 0, 0.6, 0.75, 1.2); at(0.3, 0.55, 0.2, 0.42, 0.4, 0.9); at(0.3, -0.55, -0.2, 0.42, 0.4, 0.9); }
    }
    const [mx, my] = P(0.5);
    this.flower(mx, my, r * 0.75, h * 0.45, 5, h * 0.9);
  }

  vessel(p: number[][], h: number, ribs = 0, x = 0, z = 0) {
    const cols = [-1, 0, 1];
    const rows = this.rich ? p : p.filter((_, i) => i % 2 === 0 || i === p.length - 1);
    let prev = 0;
    rows.forEach(([y, r, ao = 1], i) => {
      const a = rows[Math.max(0, i - 1)], b = rows[Math.min(rows.length - 1, i + 1)], ny = Math.max(-0.25, Math.min(0.8, (a[1] - b[1]) / Math.max(0.01, b[0] - a[0])));
      const row = this.v.length / S;
      for (const c of cols) this.vert(x + c * r, y, z + h * Math.sqrt(1 - c * c * 0.96), c * 1.1, ny * 0.8, 1, ao * (Math.abs(c) === 1 ? 0.8 : 1), ribs ? (c * 0.5 + 0.5) * ribs : NaN, y);
      if (i) for (let j = 0; j < 2; j++) this.quad(prev + j, prev + j + 1, row + j + 1, row + j);
      prev = row;
    });
  }

  plaque(out: V2[], cx: number, cy: number, rings: number[][]) {
    const n = out.length;
    let prev = 0;
    rings.forEach(([k, h, lean, ao], i) => {
      if (k === 0) { const c = this.vert(cx, cy, h, 0, 0, 1, ao); for (let j = 0; j < n; j++) this.tri(prev + j, prev + ((j + 1) % n), c); return; }
      const row = this.v.length / S;
      for (let j = 0; j < n; j++) {
        const a = out[(j + n - 1) % n], b = out[(j + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        this.vert(cx + (out[j][0] - cx) * k, cy + (out[j][1] - cy) * k, h, ((b[1] - a[1]) / l) * lean, (-(b[0] - a[0]) / l) * lean, 1, ao);
      }
      if (i) for (let j = 0; j < n; j++) this.quad(prev + j, prev + ((j + 1) % n), row + ((j + 1) % n), row + j);
      prev = row;
    });
  }

  field(x0: number, x1: number, y0: number, y1: number, e: number, top = 0.7) {
    const xs = [x0, x0 + e, x1 - e, x1], ys = [y0, y0 + e, y1 - e * 1.5, y1], r0 = this.v.length / S;
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const edge = i === 0 || i === 3 || j === 0;
      this.vert(xs[i], ys[j], 0, 0, 0, 1, j === 3 ? top : edge ? this.ground * 0.85 : this.ground);
      if (i && j) { const q = r0 + i * 4 + j; this.quad(q - 5, q - 1, q, q - 4); }
    }
  }

  bake(x0: number, x1: number, y0: number, y1: number, rim: number, reach: number, strength: number) {
    const V = this.v, I = this.idx, cell = reach / 6, pad = 8;
    const W = Math.ceil((x1 - x0) / cell) + 2 * pad + 1, H = Math.ceil((y1 - y0) / cell) + 2 * pad + 1, Z = new Float32Array(W * H).fill(rim);
    const iw = W - 2 * pad, ih = H - 2 * pad;
    for (let j = 0; j < ih; j++) Z.fill(0, (j + pad) * W + pad, (j + pad) * W + pad + iw);
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * S, b = I[t + 1] * S, c = I[t + 2] * S;
      const ax = (V[a] - x0) / cell + pad, ay = (V[a + 1] - y0) / cell + pad, bx = (V[b] - V[a]) / cell, by = (V[b + 1] - V[a + 1]) / cell, cx = (V[c] - V[a]) / cell, cy = (V[c + 1] - V[a + 1]) / cell;
      const A = bx * cy - by * cx;
      if (A < 1e-6) continue;
      const ya = Math.max(0, Math.ceil(ay + Math.min(0, by, cy))), yb = Math.min(H - 1, ay + Math.max(0, by, cy));
      const xa = Math.max(0, Math.ceil(ax + Math.min(0, bx, cx))), xb = Math.min(W - 1, ax + Math.max(0, bx, cx));
      for (let y = ya; y <= yb; y++) for (let x = xa; x <= xb; x++) {
        const px = x - ax, py = y - ay, u = (px * cy - py * cx) / A, w = (bx * py - by * px) / A;
        if (u < 0 || w < 0 || u + w > 1) continue;
        const z = V[a + 2] + u * (V[b + 2] - V[a + 2]) + w * (V[c + 2] - V[a + 2]), q = y * W + x;
        if (z > Z[q]) Z[q] = z;
      }
    }
    const dirs = 8, steps = 4, off: number[] = [], dist: number[] = [], wt: number[] = [];
    for (let d = 0; d < dirs; d++) {
      const an = ((d + 0.5) / dirs) * 2 * PI;
      wt.push(1 + 0.7 * Math.sin(an));
      for (let s = 1; s <= steps; s++) { const r = 1 + 5 * (s / steps) ** 1.3; off.push(Math.round(Math.sin(an) * r) * W + Math.round(Math.cos(an) * r)); dist.push((r * cell) / 1.6); }
    }
    const tot = wt.reduce((a, b) => a + b, 0);
    for (let i = 0; i < V.length; i += S) {
      if (V[i + 2] < 0.002) continue;
      const gx = Math.min(W - pad, Math.max(pad, Math.round((V[i] - x0) / cell) + pad)), gy = Math.min(H - pad, Math.max(pad, Math.round((V[i + 1] - y0) / cell) + pad));
      const q = gy * W + gx, z = V[i + 2];
      let occ = 0;
      for (let d = 0; d < dirs; d++) {
        let m = 0;
        for (let s = 0; s < steps; s++) { const o = d * steps + s, sl = (Z[q + off[o]] - z) / dist[o]; if (sl > m) m = sl; }
        occ += (wt[d] * m) / Math.sqrt(1 + m * m);
      }
      V[i + 6] = sat(V[i + 6] * (1 - strength * (occ / tot)));
    }
  }
}

const held = new Map<string, Work>();
function once(key: string, q: number, make: (C: Work) => void) {
  const id = key + q;
  let c = held.get(id);
  if (!c) { c = new Work(q); make(c); held.set(id, c); }
  return c;
}

function lay(C: Work, m: MeshBuf, e: Edge, s: number, y: number, o: number, col: Surf, ao: number, low = col.c, sx = 1, top = 1e9, sky = 0) {
  m.paint(col);
  const v0 = m.nv, V = C.v;
  m.room(v0 + V.length / S, m.ni + C.idx.length);
  const ramp = Array.from({ length: 26 }, (_, i) => (low === col.c ? toned(col, 1 - 0.5 * (1 - i / 25) * ao) : mixc(low, col.c, i / 25)));
  for (let i = 0; i < V.length; i += S) {
    const x = s + V[i] * sx, yy = y + V[i + 1], d = o + V[i + 2];
    const a = sat(V[i + 6] + sky * V[i + 4]);
    const k = 0.5 + 0.5 * (1 - (1 - a) * ao) * (1 - 0.15 * sat(1 - (top - yy) / 0.25));
    m.col = ramp[Math.round(a * 25)];
    const cut = V[i + 9] > 0;
    m.style = cut ? CUTS : 0;
    m.v(e.a[0] + e.tx * x + e.nx * d, yy, e.a[1] + e.tz * x + e.nz * d, (e.tx * V[i + 3] + e.nx * V[i + 5]) * k, V[i + 4] * k, (e.tz * V[i + 3] + e.nz * V[i + 5]) * k, cut ? V[i + 7] : x, cut ? V[i + 8] : yy);
  }
  for (let i = 0; i < C.idx.length; i++) m.idx[m.ni++] = v0 + C.idx[i];
  m.paint(col);
}

const hang = (a: V2, b: V2, sag: number) => (t: number): V2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * (1 - Math.abs(2 * t - 1) ** 2.1)];

function outline(half: V2[], cy: number, w: number, h: number, per: number): V2[] {
  const r = spline(half, per).map(([x, y]): V2 => [x * w, cy + y * h]);
  return [...r, ...r.slice(1, -1).reverse().map(([x, y]): V2 => [-x, y])];
}

function overdoor(C: Work, hw: number, H: number) {
  const cy = H * 0.5, sw = 0.13, sh = H * 0.31, d = 0.04, R = C.rich;
  C.ground = 0.88;
  if (R) C.field(-hw - 0.015, hw + 0.015, -0.01, H + 0.03, 0.05, 0.72);
  const out = outline([[0, -1], [0.42, -0.88], [0.72, -0.58], [0.92, -0.15], [1, 0.3], [0.88, 0.68], [0.55, 0.92], [0, 1]], cy, sw, sh, C.n(2, 1));
  if (R) {
    C.halo(0, cy, sw * 1.1, sh * 1.05, 0.03, 8);
    C.plaque(out, 0, cy, [[1.14, 0, 1.5, 0.5], [1.04, d * 1.1, 0.8, 1]]);
    C.plaque(out, 0, cy, [[1.04, d * 1.1, 0.1, 1], [0.9, d * 1.1, -0.1, 1]]);
    C.plaque(out, 0, cy, [[0.9, d * 1.1, -1.2, 0.75], [0.84, d * 0.75, -0.8, 0.55]]);
    C.plaque(out, 0, cy, [[0.84, d * 0.75, 0.45, 0.85], [0.55, d * 0.95, 0.18, 1], [0, d, 0, 1]]);
  } else C.plaque(out, 0, cy, [[1.12, 0, 1, 0.5], [0.9, d, 0.3, 1], [0, d, 0, 0.95]]);
  C.acanthus(0, cy + sh * 0.95, PI / 2, 0.12, 0.045, d * 0.9, 0, 2);
  C.acanthus(0, cy - sh * 0.95, -PI / 2, 0.11, 0.05, d * 0.9, 0, 2);
  C.both(() => {
    const E = (t: number) => sw * Math.sqrt(Math.max(0.05, 1 - t * t * 0.85)) * (1 + 0.08 * t), Y = (t: number) => cy + t * sh;
    const bed = (t: number): V2 => [E(t * 2 - 1) + 0.06 + 0.05 * bow(t), Y(t * 2.1 - 1.05)];
    if (R) {
      C.sweep(path(8, bed), (t) => 0.06 + 0.03 * bow(t), d * 0.4, 0, CORD, undefined, 0.7, 0.025);
      for (let i = 0; i < 8; i++) {
        const t = i / 7, [x, y] = bed(t);
        C.chip(x + 0.01, y - 0.03, mix(0.1, 1.5, t) + (i % 2) * 0.3, 0.11, 0.034, 0, d * 0.6, 0.9, 0.2);
      }
      C.chip(0.03, Y(1.0), 0.9, 0.1, 0.03, 0, d * 0.7);
    }
    C.acanthus(E(-0.8), Y(-0.85), -0.2, 0.27, 0.065, d * 0.85, 1.8, 4, 0.004);
    C.acanthus(E(-0.2), Y(-0.25), 0.1, 0.24, 0.062, d * 0.9, 1.6, 4, 0.006);
    C.acanthus(E(0.35), Y(0.3), 0.25, 0.17, 0.05, d * 0.85, 1.4, 3, 0.006);
    if (R) {
      C.acanthus(0.03, Y(-1.02), -0.3, 0.16, 0.042, d * 0.95, 0.8, 3, 0.006);
      C.flower(E(-0.5) + 0.15, Y(-0.5), 0.04, d * 0.5, 6, d * 0.7);
      C.flower(E(0.1) + 0.14, Y(0.1), 0.034, d * 0.5, 5, d * 0.7, 0.5);
    }
    C.scroll(E(0.7) + 0.09, Y(0.86), 0.058, PI, -7, d * 1.1, [[E(0.1) + 0.03, Y(0.1)], [E(0.5) + 0.032, Y(0.55)]], 0.004);
    C.scroll(E(-0.75) + 0.1, Y(-0.95), 0.052, PI, 7, d * 1.1, [[E(-0.1) + 0.03, Y(-0.1)], [E(-0.5) + 0.035, Y(-0.55)]], 0.004);

    const x0 = 0.37, x1 = hw - 0.14, top = H * 0.78, span = x1 - x0;
    const run = (u: number): V2 => [x0 + span * u, top + 0.01 - 0.07 * bow(u) + 0.03 * Math.sin(u * 4 * PI)];
    C.sweep(path(C.n(16, 8), run), 0.017, d * 0.7, 0, CORD, undefined, 1, 0.015);
    if (R) {
      for (let i = 0; i < 4; i++) {
        const u = 0.125 + i * 0.25, [x, y] = run(u), up = i % 2 ? 1 : -1, g = i < 2 ? 1 : -1, A = (a: number) => (g > 0 ? a : PI - a);
        const [bx, by] = run(u - g * 0.1);
        C.scroll(x, y + up * 0.055, 0.046, up > 0 ? -PI / 2 : PI / 2, up * g * 6.5, d * 0.8, [[bx, by]]);
        C.acanthus(bx, by, A(-up * 0.6), 0.18, 0.046, d * 0.75, g * up * 0.9, 3);
        const [lx, ly] = run(u + g * 0.04);
        C.chip(lx, ly, A(-up * 0.5), 0.09, 0.026, 0, d * 0.65, 0.95);
      }
      C.ribbon([[x1, top], [x1 + 0.05, top - 0.12], [x1 + 0.03, top - 0.26], [x1 + 0.075, top - 0.4]], 0.028, d * 0.7, 1.5);
      C.ribbon([[x1 - 0.01, top], [x1 - 0.03, top - 0.14], [x1 - 0.08, top - 0.27], [x1 - 0.15, top - 0.3]], 0.024, d * 0.65, 1.2);
      C.chip(x1, top + 0.01, 0.8, 0.1, 0.028, 0, d * 0.6);
      C.ribbon([[x0, top], [x0 + 0.02, top - 0.12], [x0 - 0.01, top - 0.22], [x0 + 0.05, top - 0.3]], 0.022, d * 0.65, 1.2);
    }
    C.garland(hang([x0, top], [x1, top], H * 0.5), 0.058, d * 1.2, 14, 0.035);
    for (const [x, r] of [[x0, 0.055], [x1, 0.066]]) {
      C.halo(x, top, r, r, 0.02, 6);
      if (R) C.turned(x, top, r * 1.1, r * 1.1, [[1, 0, 0.6], [0.75, d * 0.8, 1], [0.3, d * 0.9, 0.7]], 8, 0, 0, 10);
      C.flower(x, top, r * 0.8, d * 0.6, 6, d * 0.7, 0.3);
    }
  });
}

export function festoon(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, c: Surf, rich: boolean) {
  const hw = (s1 - s0) / 2, H = y1 - y0;
  const C = once('door', rich ? 2 : 0, (C) => {
    overdoor(C, hw, H);
    if (rich) C.bake(-hw, hw, 0, H, 0.02, 0.05, 0.6);
  });
  lay(C, m, e, s0 + hw, y0, o, c, 0.95, c.c, 1, y1 + 0.03, 0.35);
}

function stack(C: Work, r: number, H: number) {
  const d = 0.02, R = C.rich, u = H / 100;
  C.ground = 0.86;
  if (R) C.field(-r * 1.096, r * 1.096, -0.03, H + 0.03, 0.025, 0.8);
  const Y = (t: number) => t * u, at = (x: number, t: number): V2 => [x * r, Y(t)];
  const pot = (t0: number, p: number[][], ribs = 0, k = 1) => C.vessel(p.map(([t, w, ao = 1]) => [Y(t0 + t), w * r, 0.5 + 0.5 * ao]), d * k, ribs);
  const pair = (t: number, x: number, rad: number, a0: number, turn: number, lead: V2[] = []) =>
    C.both(() => C.scroll(x * r, Y(t), rad * r, a0, turn, d * 0.95, lead.map(([a, b]) => at(a, b)), 0, 0.26));
  const leaves = (t: number, x: number, a: number, len: number, w: number, bend: number) =>
    C.both(() => C.leaf(x * r, Y(t), a, len * r, w * r, d * 0.9, bend));
  const sprigs = (t: number, x: number, a: number, len: number) => { if (R) C.both(() => { C.chip(x * r, Y(t), a, len * r, 0.17 * r, 0, d * 0.8); C.chip(x * r, Y(t + 0.8), a + 0.6, len * 0.8 * r, 0.15 * r, 0, d * 0.7); }); };
  const chips = (t: number, x: number, a: number, len: number, w = 0.16) => { if (R) C.both(() => C.chip(x * r, Y(t), a, len * r, w * r, 0, d * 0.8)); };
  const stems = (c: V2[], w = 0.13) => C.both(() => C.sweep(spline(c.map(([x, t]) => at(x, t)), C.n(2, 1)), w * r, d * 0.85));
  const collar = (t: number, w: number) => pot(t, [[0, w * 0.8, 0.6], [0.4, w], [1, w * 0.8, 0.8]], 0, 1.15);
  const sheaf = (t0: number, t1: number, w: number) => {
    C.sweep([[0, Y(t0)], [0, Y((t0 + t1) / 2)], [0, Y(t1)]], (t) => r * w * (1 - 0.4 * t), d * 0.8, 0, CORD, { across: 2 });
  };
  C.sweep([[0, 0], [0, H]], r * 0.12, d * 0.5);

  pot(0, [[0, 0.85], [1.4, 0.85], [1.8, 0.55, 0.7], [2.8, 0.55], [3.3, 0.22, 0.7], [4.3, 0.25, 0.8]]);
  pot(4.3, [[0, 0.25, 0.7], [1.5, 0.62], [3.2, 0.75], [4.5, 0.62, 0.8]], 5);
  pot(8.8, [[0, 0.62, 0.7], [0.5, 0.85], [1.2, 0.85], [1.6, 0.3, 0.7]]);
  leaves(10, 0.2, 0.5, 1.0, 0.26, 1.2);
  pot(13.5, [[0, 0.2, 0.7], [1, 0.6], [2.2, 0.92], [2.8, 0.92, 0.8]], 5);
  if (R) C.sweep(path(6, hang(at(-0.8, 19.5), at(0.8, 19.5), r * 0.5)), (t) => r * (0.1 + 0.12 * bow(t)), d, 0, CORD, { n: 8, skew: 0.8 });
  C.both(() => C.boss(0.75 * r, Y(19.5), r * 0.2, d, 0, r * 0.2, 5));
  sprigs(17.5, 0.1, 0.7, 0.8);
  const lyre = (t: number) => {
    pair(t + 2.2, 0.52, 0.46, PI, 6, [[0.05, t - 0.5]]);
    pair(t + 6.8, 0.52, 0.46, PI, -6, [[0.08, t + 4.5]]);
    C.boss(0, Y(t + 4.5), r * 0.2, d * 1.15, 0, r * 0.3, 5);
    chips(t + 4, 0.15, 0.3, 0.8, 0.2);
  };
  lyre(20.5);
  pot(30, [[0, 0.4], [0.8, 0.2, 0.7], [2, 0.6], [3.2, 0.9], [3.7, 0.9, 0.8]], 5);
  sheaf(33.5, 44, 0.3);
  for (let i = 0; i < 3; i++) { leaves(33.8 + i * 3.3, 0.15, 0.45 + i * 0.1, 1.1 - i * 0.08, 0.26, 1.1); chips(35.6 + i * 3.3, 0.2, 0.5, 0.75); }
  collar(44, 0.45);
  pot(45, [[0, 0.2, 0.7], [1.5, 0.55], [3.5, 0.62], [5.5, 0.4, 0.85]], 4);
  pot(50.5, [[0, 0.4, 0.8], [0.8, 0.28, 0.8], [1.3, 0.6], [2, 0.6], [2.3, 0.2, 0.7]]);
  if (R) stems([[0.45, 52], [0.92, 51], [0.9, 49], [0.55, 48]], 0.1);
  lyre(53.5);
  collar(63, 0.5);
  sheaf(64, 78, 0.28);
  for (let i = 0; i < 4; i++) {
    const t = 64.2 + i * 3.4;
    if (i % 2) pair(t + 1.8, 0.55, 0.42, PI, i === 1 ? -6 : 6, [[0.1, t]]);
    else leaves(t, 0.15, 0.4, 1.15, 0.3, 1.2);
  }
  pot(78.5, [[0, 0.3, 0.7], [1, 0.2], [2.3, 0.6], [3.8, 0.92], [4.5, 0.95, 0.8]], 5);
  stems([[0.3, 83], [0.75, 85.5], [0.8, 90], [0.6, 93.5], [0.2, 95]], 0.14);
  sheaf(83, 94, 0.32);
  sprigs(85.5, 0.15, 0.7, 0.6); sprigs(89.5, 0.15, 0.7, 0.6);
  pair(97.2, 0.5, 0.48, PI, -6, [[0.1, 94]]);
}

export function candelabrum(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o: number, w: number, c: Surf, rich: boolean) {
  const H = y1 - y0, r = w / 2;
  const C = once('jamb', rich ? 2 : 0, (C) => {
    stack(C, r * 0.95, H);
    if (rich) C.bake(-r, r, 0, H, 0.016, 0.03, 0.55);
  });
  lay(C, m, e, s, y0, o, c, 0.9, c.c, 1, 1e9, 0.35);
}

function cast(C: Work, hw: number, H: number) {
  const cy = H / 2, R = H * 0.58, d = 0.035;
  C.ground = 0.5;
  if (!C.rich) {
    C.turned(0, cy, R, R, [[1, 0, 0.4], [0.82, d, 1], [0, d * 0.6, 0.7]], 10);
    C.both(() => C.garland(hang([R, H * 0.8], [hw - 0.1, H * 0.8], H * 0.4), H * 0.17, d * 0.9, 0));
    return;
  }
  const n = C.n(16, 10, 12);
  C.turned(0, cy, R, R, C.q > 1 ? [[1, 0, 0.4], [0.95, d, 1], [0.88, d, 0.95], [0.82, d * 0.3, 0.4]] : [[1, 0, 0.4], [0.92, d, 1], [0.82, d * 0.3, 0.4]], n, 0, 0, 0, C.q > 1);
  if (C.q < 2) C.turned(0, cy, R, R, [[0.84, d * 0.35, 0.5], [0.72, d * 0.8, 1], [0.5, d * 0.6, 0.55], [0.4, d * 1.1, 1], [0.15, d * 0.9, 0.6]], n, 0, 0, 16);
  else C.turned(0, cy, R, R, [[0.84, d * 0.35, 0.5], [0.76, d * 0.75, 1], [0.45, d * 0.6, 0.6]], n, 0, 0, 20);
  const petals = C.q > 1 ? 12 : 0, da = PI / 12;
  for (let i = 0; i < petals; i++) {
    const a = 0.2 + i * 2 * da;
    const V = (k: number, o: number, z: number, rad: number, tan: number, ao: number) => {
      const c = Math.cos(a + o * da), s = Math.sin(a + o * da);
      return C.vert(c * R * k, cy + s * R * k, z * d, c * rad - s * tan, s * rad + c * tan, 1, ao);
    };
    const l0 = V(0.15, -1, 0.9, -0.3, -0.5, 0.5), r0 = V(0.15, 1, 0.9, -0.3, 0.5, 0.5);
    const l1 = V(0.47, -0.92, 0.85, 0.3, -0.6, 0.6), r1 = V(0.47, 0.92, 0.85, 0.3, 0.6, 0.6);
    const mid = V(0.36, 0, 1.2, 0, 0, 1), tip = V(0.54, 0, 0.8, 1, 0, 0.85);
    C.tri(l0, l1, mid); C.tri(l1, tip, mid); C.tri(tip, r1, mid); C.tri(r1, r0, mid); C.tri(r0, l0, mid);
  }
  C.turned(0, cy, R * 0.2, R * 0.2, C.q > 1 ? [[1, d * 0.8, 0.4], [0.75, d * 1.5, 1], [0, d * 1.75, 1]] : [[1, d * 0.8, 0.4], [0, d * 1.7, 1]], 8);
  C.both(() => {
    const x0 = R + 0.05, x1 = hw - 0.09, top = H * 0.8, mid = (x0 + x1) / 2;
    if (C.q > 1) C.ribbon([[R * 0.85, H * 0.3], [R + 0.05, H * 0.22], [R + 0.1, H * 0.08], [R + 0.2, H * 0.07], [R + 0.23, H * 0.18]], 0.026, d * 0.7, 1.2);
    else C.sweep([[R * 0.9, H * 0.28], [R + 0.12, H * 0.08], [R + 0.23, H * 0.16]], 0.024, d * 0.6);
    if (C.q > 1) {
      C.ribbon([[mid - 0.02, H * 0.32], [mid + 0.02, H * 0.14], [mid + 0.11, H * 0.07], [mid + 0.17, H * 0.18]], 0.024, d * 0.7, 1);
      C.ribbon([[x0, top], [mid - 0.08, top - 0.1], [mid, top - 0.04], [mid + 0.1, top - 0.1], [x1, top]], 0.022, d * 0.7, 2);
      C.flower(mid, top - 0.05, 0.045, d * 0.9, 5);
    } else C.sweep([[x0, top], [mid, top - 0.08], [x1, top]], 0.02, d * 0.6);
    C.garland(hang([x0, top], [x1, top], H * 0.38), H * 0.15, d, C.n(8, 4, 7), C.q > 1 ? 0.025 : 0);
    C.sweep([[x1, top], [x1, H * 0.05]], (t) => 0.045 - 0.03 * t, d * 0.6, 0, CORD, C.q > 1 ? undefined : { n: 8, skew: -0.8 }, C.q > 1 ? 0.7 : 1);
    if (C.q > 1) for (let i = 0; i < 3; i++) for (const q of [-1, 1]) C.chip(x1, top - 0.03 - i * 0.09, -PI / 2 + q * 0.3, 0.13, 0.03 - i * 0.005, d * 0.3, d * 0.9);
    for (const [x, r] of [[x0, 0.05], [x1, 0.058]]) if (C.q > 1) C.flower(x, top, r, d * 0.6, 5, d * 0.6); else C.boss(x, top, r, d * 1.1, 0, r, 6);
  });
}

export function spandrel(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, c: Surf, low: number, q: number) {
  const hw = 0.8, H = y1 - y0;
  lay(once('cast', q, (C) => cast(C, hw, H)), m, e, (s0 + s1) / 2, y0, o, c, 0.85, low, (s1 - s0) / 2 / hw, 1e9, 0.15);
}

export function urn(m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o: number, w: number, c: Surf) {
  const H = y1 - y0, r = w / 2, d = 0.016;
  const C = once('urn', 2, (C) => {
    C.vessel([[0.36, 0.45], [0.4, 0.15], [0.45, 0.2], [0.5, 0.55], [0.6, 0.72], [0.66, 0.78], [0.68, 0.4], [0.73, 0.35], [0.78, 0.08]].map(([u, k]) => [u * H, k * r]), d, 7);
    for (const [u, k, h] of [[0.34, 0.8, 0.025], [0.24, 0.62, 0.07], [0.14, 0.8, 0.025]]) C.sweep([[-r * k, u * H], [r * k, u * H]], h * H, d * 0.8, 0, STRAP);
    C.sweep(path(5, (t) => [(t * 1.6 - 0.8) * r, (0.94 - 0.1 * 4 * t * (1 - t)) * H]), (t) => 0.015 + 0.02 * Math.sin(PI * t), d * 0.8);
    C.both(() => C.turned(r * 0.75, 0.62 * H, 0.04, 0.05, [[1, 0, 0.5], [0.6, d * 0.8, 1], [0, 0, 0.6]], 6));
  });
  lay(C, m, e, s, y0, o, c, 0.3);
}

function egg(C: Work, x: number, y: number, r: number, h: number, z = 0, pitch = r * 2.8, n = 6) {
  C.turned(x, y, r * 1.25, r * 1.5, [[1, h * 0.5, 0.95], [0.8, h * 0.2, 0.55]], n, z, PI / 2);
  C.turned(x, y + r * 0.05, r * 0.98, r * 1.25, [[1, h * 0.2, 0.65], [0.7, h * 0.9, 1], [0, h * 1.15, 1]], n, z, PI / 2);
  if (x > pitch / 2) return;
  const dx = x + pitch / 2;
  C.tri(C.vert(dx - r * 0.3, y + r * 1.2, z + h * 0.3, -0.5, 0, 1, 0.9), C.vert(dx + r * 0.3, y + r * 1.2, z + h * 0.3, 0.5, 0, 1, 0.9), C.vert(dx, y - r * 1.4, z + h * 0.6, 0, -0.3, 1, 0.8));
}

export function frieze(m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o: number, c: Surf) {
  const L = s1 - s0;
  const C = once('frieze', 2, (C) => {
    const n = Math.round(L / 0.16), p = L / n;
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * p;
      C.turned(x, 0.115, p * 0.52, 0.04, [[1, 0.002, 0.65], [0.75, 0.016, 1], [0.5, 0.002, 0.6]], 6, 0, 0);
    }
    const k = Math.round(L / 0.1), q = L / k;
    for (let i = 0; i < k; i++) {
      const x = (i + 0.5) * q;
      C.turned(x, 0.195, 0.032, 0.038, [[1, 0, 0.5], [0, 0.032, 1]], 6, 0.05, PI / 2);
      if (i < k - 1) C.tri(C.vert(x + q / 2 - 0.01, 0.225, 0.085, 0, 0.3, 1, 0.9), C.vert(x + q / 2 + 0.01, 0.225, 0.085, 0, 0.3, 1, 0.9), C.vert(x + q / 2, 0.165, 0.03, 0, -0.5, 1, 0.7));
    }
    C.sweep([[0, 0.29], [L, 0.29]], 0.034, 0.008, 0.14, [[1, 0, 0.6, 0.9], [0, 1, 0, 1], [-1, 0, -0.3, 0.9]], { n: Math.round(L / 0.09), skew: 0.35 });
  });
  lay(C, m, e, s0, y, o, c, 1, c.c, 1, 1e9, 0.3);
}

export function ionic(m: MeshBuf, e: Edge, s: number, y: number, o: number, x: number, r: number, c: Surf) {
  const C = once('ionic', 2, (C) => {
    const back = -0.028, strap: Sec = [[1, 0, 1.3, 0.6], [0.2, 1, 0.15, 1], [-1, 0, -1.3, 0.6]];
    C.both(() => {
      C.turned(x, 0, r, r, [[1, 0.002, 0.65], [0, 0.004, 0.6]], 16);
      const a = C.vert(0, r * 0.95, back, 0, 0, 1, 0.65), b = C.vert(x, r * 0.95, back, 0, 0, 1, 0.65), cc = C.vert(x, -r * 0.05, back, 0, 0, 1, 0.6), dd = C.vert(0, -r * 0.05, back, 0, 0, 1, 0.6);
      C.quad(a, dd, cc, b);
      const lead = path(3, (t) => [x * t, r * (0.7 + 0.2 * t * t)]).slice(0, -1);
      const sp = path(28, (t) => { const an = PI / 2 - t * 12.5, q = r * (0.9 - 0.7 * t); return [x + Math.cos(an) * q, Math.sin(an) * q]; });
      C.sweep([...lead, ...sp], (t) => 0.03 - 0.016 * t, 0.03, (t) => back * (1 - sat(t * 9)), strap);
      C.sweep(path(4, (t) => [x * 0.8 * t, r * (0.1 + 0.3 * t * t)]), 0.018, 0.026, back, CORD);
      C.boss(x, 0, 0.036, 0.045, 0, 0.036, 6);
    });
    for (let i = -1; i <= 1; i++) egg(C, i * 0.09, -r * 0.5, 0.034, 0.04, 0.02 - Math.abs(i) * 0.02, 0.09, 8);
  });
  lay(C, m, e, s, y, o, c, 1, c.c, 1, 1e9, 0.3);
}

export function crest(m: MeshBuf, e: Edge, s: number, y: number, o: number, c: Surf) {
  const C = once('crest', 1, (C) => {
    const cy = 0.56, d = 0.05;
    C.turned(0, cy, 0.21, 0.33, [[1, 0, 0.5], [0.9, d, 1], [0.78, d * 0.5, 0.5], [0, d * 1.5, 1]], 14);
    C.both(() => {
      C.scroll(0.24, 0.8, 0.075, PI * 0.8, -6.5, d * 0.9, [[0.19, 0.62]]);
      C.scroll(0.23, 0.33, 0.07, PI * 1.2, 6.5, d * 0.9, [[0.19, 0.5]]);
    });
    C.acanthus(0, 0.88, PI / 2, 0.22, 0.08, d * 0.9, 0, 2);
    C.acanthus(0, 0.25, -PI / 2, 0.2, 0.08, d * 0.9, 0, 2);
  });
  lay(C, m, e, s, y, o, c, 0.9, c.c, 1, 1e9, 0.3);
}
