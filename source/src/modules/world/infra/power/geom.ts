import type { XZ } from '../../../../core/data.ts';
import type { Terrain } from '../../terrain.ts';
import { Kit, type V } from '../kit.ts';
import type { Sink } from '../types.ts';

export const add3 = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const sub3 = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot3 = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len3 = (a: V) => Math.hypot(a[0], a[1], a[2]);
export const norm3 = (a: V): V => { const l = len3(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const mix3 = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const up3 = (a: V, h: number): V => [a[0], a[1] + h, a[2]];
export const dir2 = (a: XZ, b: XZ): XZ => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
export const yawZ = (dx: number, dz: number) => Math.atan2(dx, dz);

export class Frame {
  x: number; y: number; z: number; yaw: number; c: number; s: number;
  constructor(x: number, y: number, z: number, yaw: number) { this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.c = Math.cos(yaw); this.s = Math.sin(yaw); }
  P(x: number, y: number, z: number): V { return [this.x + x * this.c + z * this.s, this.y + y, this.z - x * this.s + z * this.c]; }
  XZ(x: number, z: number): XZ { return [this.x + x * this.c + z * this.s, this.z - x * this.s + z * this.c]; }
  local(x: number, z: number): XZ { const dx = x - this.x, dz = z - this.z; return [dx * this.c - dz * this.s, dx * this.s + dz * this.c]; }
  child(x: number, y: number, z: number, turn = 0) { const p = this.P(x, y, z); return new Frame(p[0], p[1], p[2], this.yaw + turn); }
  on<T extends Kit>(k: T): T { k.frame(this.x, this.y, this.z, this.yaw); return k; }
}

export const GALV = 0xa9adb0, DARKSTEEL = 0x63686d, ANSI = 0x97a0a6, ANSI2 = 0x6f7d6a, PORCELAIN = 0x8f979d, SKY = 0xaab3ba, BROWN = 0x5a3a2c,
  POLYMER = 0x7d868c, ALU = 0xc4c8ca, BLACK = 0x26282a, COPPER = 0xa66a45, YELLOW = 0xe0b020, GREEN = 0x4f5c46;


export const WIRE = 'power.wire', FABRIC = 'power.fence';
export interface Gauge { r: number; color: number; reach: number }
export const HV: Gauge = { r: 0.018, color: 0x6c6e70, reach: 1100 };
export const STATIC: Gauge = { r: 0.009, color: 0x606264, reach: 800 };
export const PRIMARY: Gauge = { r: 0.009, color: 0x66686a, reach: 480 };
export const TRIPLEX: Gauge = { r: 0.013, color: 0x505152, reach: 420 };
export const COMMS: Gauge = { r: 0.015, color: 0x3c3d3e, reach: 420 };
export const COMMS2: Gauge = { r: 0.011, color: 0x3c3d3e, reach: 340 };
export const DROP: Gauge = { r: 0.011, color: 0x48494a, reach: 220 };
export const GUY: Gauge = { r: 0.008, color: 0x707274, reach: 180 };
export const LEAD: Gauge = { r: 0.011, color: 0x3c3c3c, reach: 170 };
export const JUMPER: Gauge = { r: 0.018, color: 0x74777a, reach: 360 };
export const BARB: Gauge = { r: 0.006, color: 0x74777a, reach: 140 };

const bytes = (hex: number, k = 1): [number, number, number] => [hex >> 16, (hex >> 8) & 255, hex & 255].map((v) => Math.min(255, Math.pow(v / 255, 2.2) * 255 * k)) as [number, number, number];
const shaded = new Map<number, [number, number, number]>();

function raw(k: Kit, p: V, n: V, u: number, v: number, c: number[], a: number) {
  const i = k.pos.length / 3;
  k.pos.push(p[0], p[1], p[2]); k.nor.push(Math.round(n[0] * 127), Math.round(n[1] * 127), Math.round(n[2] * 127)); k.uv.push(u, v);
  k.col.push(c[0], c[1], c[2], a);
  return i;
}

export function cable(o: Sink, pts: V[], g: Gauge, reach = g.reach) {
  const n = pts.length;
  if (n < 2) return;
  const k = o.own(WIRE), i0 = k.n, a = 255;
  let c = shaded.get(g.color);
  if (!c) shaded.set(g.color, (c = bytes(g.color)));
  for (let i = 0; i < n; i++) {
    let t = norm3(sub3(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
    if (len3(t) < 0.5) t = [1, 0, 0];
    raw(k, pts[i], t, -g.r, reach, c, a); raw(k, pts[i], t, g.r, reach, c, a);
    if (i) { const j = i0 + i * 2 - 2; k.idx.push(j, j + 1, j + 3, j, j + 3, j + 2); }
  }
}

const K = 0.9, K0 = Math.cosh(K);
export const droop = (u: number) => (K0 - Math.cosh((2 * u - 1) * K)) / (K0 - 1);
export function hang(a: V, b: V, sag: number, n: number): V[] {
  const out: V[] = [];
  for (let i = 0; i <= n; i++) { const u = i / n, p = mix3(a, b, u); p[1] -= sag * droop(u); out.push(p); }
  return out;
}
export const strung = (o: Sink, a: V, b: V, sag: number, g: Gauge, n?: number, reach?: number) =>
  cable(o, hang(a, b, sag, n ?? Math.max(2, Math.min(o.lod ? 6 : 14, Math.round(len3(sub3(b, a)) / (o.lod ? 25 : 9))))), g, reach);

export function bow(a: V, via: V, b: V, n = 6): V[] {
  const out: V[] = [];
  for (let i = 0; i <= n; i++) { const t = i / n; out.push(mix3(mix3(a, via, t), mix3(via, b, t), t)); }
  return out;
}
export const lead = (o: Sink, a: V, b: V, slack = 0.15, g = LEAD) => { if (!o.lod) cable(o, hang(a, b, slack, 5), g); };

export function fabric(o: Sink, a0: V, b0: V, b1: V, a1: V, u0 = 0, color = 0x666a6d) {
  const k = o.own(FABRIC), c = bytes(color), w = Math.hypot(b0[0] - a0[0], b0[2] - a0[2]) || 1;
  const n = [-(b0[2] - a0[2]) / w, 0, (b0[0] - a0[0]) / w];
  const i = raw(k, a0, n, u0, 0, c, 255);
  raw(k, b0, n, u0 + w, 0, c, 255); raw(k, b1, n, u0 + w, b1[1] - b0[1], c, 255); raw(k, a1, n, u0, a1[1] - a0[1], c, 255);
  k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}


function basis(Z: V): [V, V] {
  const X = norm3(cross3(Math.abs(Z[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], Z));
  return [X, cross3(Z, X)];
}

export function spin(k: Kit, a: V, b: V, outline: number[][], seg = 10, smooth = false) {
  const Z = norm3(sub3(b, a)), [X, Y] = basis(Z), m = outline.length - 1;
  const E: number[][] = [];
  for (let i = 0; i < m; i++) { const dr = outline[i + 1][0] - outline[i][0], dh = outline[i + 1][1] - outline[i][1], l = Math.hypot(dr, dh) || 1; E.push([dh / l, -dr / l]); }
  const dirs: V[] = [];
  for (let s = 0; s <= seg; s++) { const t = (s / seg) * Math.PI * 2, c = Math.cos(t), q = Math.sin(t); dirs.push([X[0] * c + Y[0] * q, X[1] * c + Y[1] * q, X[2] * c + Y[2] * q]); }
  let rMax = 0.03; for (const q of outline) rMax = Math.max(rMax, q[0]);
  const ring = (p: number[], e: number[]) => {
    const c = add3(a, Z, p[1]), i0 = k.n;
    for (let s = 0; s <= seg; s++) { const d = dirs[s]; k.v(c[0] + d[0] * p[0], c[1] + d[1] * p[0], c[2] + d[2] * p[0], d[0] * e[0] + Z[0] * e[1], d[1] * e[0] + Z[1] * e[1], d[2] * e[0] + Z[2] * e[1], (s / seg) * rMax * 6.283, p[1] + p[0]); }
    return i0;
  };
  const blend = (i: number) => {
    const p = E[Math.max(0, i - 1)], q = E[Math.min(m - 1, i)], x = p[0] + q[0], y = p[1] + q[1], l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  };
  let prev = smooth ? ring(outline[0], blend(0)) : 0;
  for (let i = 0; i < m; i++) {
    const r0 = smooth ? prev : ring(outline[i], E[i]), r1 = ring(outline[i + 1], smooth ? blend(i + 1) : E[i]);
    for (let s = 0; s < seg; s++) k.idx.push(r0 + s, r0 + s + 1, r1 + s + 1, r0 + s, r1 + s + 1, r1 + s);
    prev = r1;
  }
}

export function drum(k: Kit, a: V, b: V, r: number, seg = 10) {
  const l = len3(sub3(b, a));
  spin(k, a, b, [[0, 0], [r, 0], [r, l], [0, l]], seg);
}

export function stick(k: Kit, a: V, b: V, w: number) { k.tube(a, b, w * 0.6, 3); }

export function groundShade(k: Kit, from: number, y0: number, h = 1.2, k0 = 0.55) {
  for (let i = from; i < k.n; i++) {
    const t = Math.min(1, Math.max(0, (k.pos[i * 3 + 1] - y0) / h)), f = k0 + (1 - k0) * t;
    for (let j = 0; j < 3; j++) k.col[i * 4 + j] *= f;
  }
}

export function place(k: Kit, s: Kit, o: V, X: V, Y: V, Z: V, scale = 1) {
  const i0 = k.n;
  for (let i = 0; i < s.n; i++) {
    const a = i * 3;
    for (let j = 0; j < 3; j++) {
      k.pos.push(o[j] + (X[j] * s.pos[a] + Y[j] * s.pos[a + 1] + Z[j] * s.pos[a + 2]) * scale);
      k.nor.push(Math.round(X[j] * s.nor[a] + Y[j] * s.nor[a + 1] + Z[j] * s.nor[a + 2]));
    }
    k.uv.push(s.uv[i * 2] + k.u0, s.uv[i * 2 + 1] + k.v0);
    k.col.push(s.col[i * 4], s.col[i * 4 + 1], s.col[i * 4 + 2], s.col[i * 4 + 3]);
  }
  for (const i of s.idx) k.idx.push(i0 + i);
}

const casts = new Map<string, Kit>();
export function cast(t: Terrain, key: string, make: (k: Kit) => void): Kit {
  let k = casts.get(key);
  if (!k) { k = new Kit(t).paint('steel'); make(k); casts.set(key, k); }
  return k;
}

export type Detail = number;

export function insulator(k: Kit, a: V, b: V, r: number, lv: Detail, color = PORCELAIN, caps = false) {
  const D = sub3(b, a), L = len3(D);
  if (L < 1e-3) return;
  const Z = [D[0] / L, D[1] / L, D[2] / L], bucket = Math.max(0.1, Math.round(L * 20) / 20), rr = Math.round(r * 200) / 200;
  const shape = cast(k.t, `ins${bucket}|${rr}|${lv}|${color}|${caps}`, (s) => {
    const end = Math.min(bucket * 0.1, rr * 0.7);
    if (lv === 0) { s.paint('matte', color, 1, 0.1); s.tube([0, 0, 0], [0, bucket, 0], rr * 0.8, 4, rr * 0.7); return; }
    s.paint('steel', GALV, 0.9, 0.2);
    const seg = lv === 1 ? 6 : lv === 2 ? 7 : 10;
    if (lv > 1) {
      s.tube([0, 0, 0], [0, end, 0], rr * (caps ? 0.35 : 0.55), 6);
      s.tube([0, bucket - end, 0], [0, bucket, 0], rr * (caps ? 0.35 : 0.55), 6);
    } else s.tube([0, 0, 0], [0, bucket, 0], rr * 0.4, 3);
    s.paint('matte', color, 1, 0.12);
    const span = bucket - 2 * end, pitch = caps ? Math.max(0.146, rr * 1.15) * (lv === 1 ? 1.8 : 1) : Math.max(0.05, rr * (lv === 1 ? 2.2 : 1.1));
    const n = Math.max(2, Math.min(lv === 1 ? 9 : caps ? 16 : lv === 2 ? 12 : 14, Math.round(span / pitch))), st = span / n, core = caps ? rr * 0.32 : rr * 0.5;
    const o: number[][] = [];
    for (let i = 0; i < n; i++) {
      const y = end + i * st, R = !caps && lv === 3 && i % 2 ? rr * 0.8 : rr;
      if (caps) {
        o.push([core, y], [R, y + st * 0.25], [core * 1.1, y + st * 0.7]);
      } else if (lv === 1) o.push([core, y], [R, y + st * 0.45]);
      else o.push([core, y], [R, y + st * 0.38], ...(lv === 3 ? [[R, y + st * 0.5]] : []), [core, y + st * 0.85]);
    }
    o.push([core, bucket - end]);
    spin(s, [0, 0, 0], [0, 1, 0], o, seg, lv === 1);
  });
  const [X, W] = basis(Z);
  const sc = L / bucket, fixed = [X, Z.map((v) => v * sc), W.map((v) => -v)];
  place(k, shape, a, fixed[0], fixed[1], fixed[2]);
}

export function pinInsulator(k: Kit, at: V, lv: Detail, color = SKY) {
  if (lv === 0) return;
  const s = cast(k.t, `pin${lv}${color}`, (q) => {
    q.paint('steel', GALV, 0.8, 0.3).tube([0, -0.02, 0], [0, 0.06, 0], 0.014, 4);
    q.paint('matte', color, 1, 0.1);
    spin(q, [0, 0, 0], [0, 1, 0], lv === 1 ? [[0.06, 0.05], [0.05, 0.14], [0.02, 0.22], [0, 0.23]] : [[0.02, 0.05], [0.075, 0.06], [0.035, 0.11], [0.065, 0.12], [0.035, 0.17], [0.05, 0.19], [0.035, 0.205], [0.05, 0.225], [0, 0.25]], lv === 1 ? 5 : 8, lv === 1);
  });
  k.stamp(s, at[0], at[1], at[2]);
}

export function angle(k: Kit, a: V, b: V, w: number, up: V = [0, 0.3, 1]) {
  const t = w * 0.14, h = w / 2;
  k.extrude([[-h, -h], [h, -h], [h, t - h], [t - h, t - h], [t - h, h], [-h, h]], a, b, { up });
}

export function member(k: Kit, a: V, b: V, w: number, lv: Detail, d = w) {
  if (lv === 0) stick(k, a, b, Math.max(w, d));
  else k.strut(a, b, w, d);
}

export function truss(k: Kit, a: V, b: V, w: number, h: number, lv: Detail, chord = 0.09, taper = 1, up: V = [0, 1, 0], shape: 'x' | 'z' = 'z') {
  const D = sub3(b, a), L = len3(D);
  if (L < 1e-3) return;
  const Z = norm3(D);
  let X = cross3(up, Z); if (len3(X) < 1e-3) X = cross3([1, 0, 0], Z);
  X = norm3(X); const Y = cross3(Z, X);
  const corner = (i: number, t: number): V => { const s = 1 + (taper - 1) * t, sx = i === 0 || i === 3 ? -0.5 : 0.5, sy = i < 2 ? -0.5 : 0.5; return add3(add3(add3(a, D, t), X, sx * w * s), Y, sy * h * s); };
  const n = Math.max(1, Math.round(L / (Math.max(w, h) * (lv === 0 ? 2.2 : 1.1))));
  const C = [0, 1, 2, 3].map((i) => Array.from({ length: n + 1 }, (_, j) => corner(i, j / n)));
  const lace = chord * 0.6;
  for (let i = 0; i < 4; i++) {
    if (lv >= 2) angle(k, C[i][0], C[i][n], chord, add3(X, Y, 0.7)); else member(k, C[i][0], C[i][n], lv ? chord : chord * 1.8, lv ? 1 : 0);
    if (lv === 0 && i % 2) continue;
    const c0 = C[i], c1 = C[(i + 1) % 4];
    for (let j = 0; j < n; j++) {
      const flip = j % 2 === 1;
      const one = (p: V, q: V) => (lv >= 2 ? angle(k, p, q, lace, add3(X, Y, 0.5)) : stick(k, p, q, lv ? lace * 1.2 : chord * 1.4));
      one(flip ? c1[j] : c0[j], flip ? c0[j + 1] : c1[j + 1]);
      if (shape === 'x' && lv) one(flip ? c0[j] : c1[j], flip ? c1[j + 1] : c0[j + 1]);
      if (lv >= 2 || (lv === 1 && j % 3 === 0)) stick(k, c0[j + 1], c1[j + 1], lace);
    }
  }
}

export function column(k: Kit, x: number, y: number, z: number, h: number, w: number, lv: Detail) {
  if (lv === 0) { k.rod(x, y, z, x, y + h, z, w * 0.6, 3); return; }
  if (lv === 1) { k.box(x, y, z, w * 0.8, h, w * 0.8); return; }
  const a = w / 2, t = w * 0.1, m = w * 0.04;
  k.extrude([[-a, -a], [a, -a], [a, t - a], [m, t - a], [m, a - t], [a, a - t], [a, a], [-a, a], [-a, a - t], [-m, a - t], [-m, t - a], [-a, t - a]], k.P(x, y, z), k.P(x, y + h, z), { up: [k.sn, 0, k.cs] });
}

export function pier(k: Kit, x: number, z: number, r: number, h = 0.4, lv: Detail = 1) {
  if (lv === 0) return;
  const i = k.n, y0 = k.oy;
  k.paint('concrete', 0xe8e4dc, 1, 0.6).cyl(x, -0.4, z, r, r * 0.96, h + 0.4, lv > 1 ? 12 : 7);
  groundShade(k, i, y0, 0.4, 0.6);
}

export function blk(k: Kit, lv: Detail, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.03, bottom = true) {
  if (lv >= 2) k.bevel(x, y, z, w, h, d, Math.min(r, Math.min(w, h, d) / 5), bottom); else k.box(x, y, z, w, h, d, bottom && lv > 0);
}

export function placard(k: Kit, x: number, y: number, z: number, w = 0.36, h = 0.26, back = false) {
  const f = back ? 1 : -1, q = (x0: number, x1: number, y0: number, y1: number, e: number) => {
    const zz = z + f * e, A = k.P(x + x0, y + y0, zz), B = k.P(x + x1, y + y0, zz), C = k.P(x + x1, y + y1, zz), D = k.P(x + x0, y + y1, zz);
    k.faceTo(A, B, C, D, k.sn * f, 0, k.cs * f);
  };
  k.paint('matte', 0xe6e4dc, 1, 0.1); q(-w / 2, w / 2, -h / 2, h / 2, 0.004);
  k.paint('matte', 0xb3221c, 1, 0.05); q(-w * 0.44, w * 0.44, h * 0.12, h * 0.42, 0.008);
  k.paint('matte', 0x1c1c1c, 1, 0); q(-w * 0.36, w * 0.36, -h * 0.12, -h * 0.0, 0.008); q(-w * 0.3, w * 0.3, -h * 0.34, -h * 0.22, 0.008);
}

export function timber(k: Kit, a: V, b: V, w: number, h: number) {
  const i0 = k.n, x = w / 2, y = h / 2, c = Math.min(w, h) * 0.2;
  k.extrude([[-x, -y], [x, -y], [x, y - c], [x - c, y], [-x + c, y], [-x, y - c]], a, b, { caps: true });
  for (let i = i0; i < k.n; i++) { const u = k.uv[i * 2]; k.uv[i * 2] = k.uv[i * 2 + 1]; k.uv[i * 2 + 1] = u; }
}
