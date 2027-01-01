import { PUMP } from '../../fuel/look.ts';
import type { Look } from '../../fuel/look.ts';
import { capOf } from '../kit.ts';
import type { Kit } from '../kit.ts';
import type { Pens } from './pens.ts';

type V = number[];
type P2 = number[];

const GAP = 0.005;
const WHITE = 0xf2f2ee, INK = 0x2a2c30, RUBBER = 0x2e3033, CHROME = 0xb9bdc1, ALLOY = 0x9da1a5, SLATE = 0x4a4e54;
const YELLOW = 0xf0c419, STOP = 0xd3201c, DIESEL = 0x2f8a3e;

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mad = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;


const chans = (c: number) => [(c >> 16) & 255, (c >> 8) & 255, c & 255];
const hex = (c: number[]) => c.reduce((s, v) => (s << 8) | Math.max(0, Math.min(255, Math.round(v))), 0);
const lin = (v: number) => Math.pow(v / 255, 2.2);
const lum = (c: number) => { const [r, g, b] = chans(c).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a: number, b: number) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a: number, b: number, t: number) => { const q = chans(b); return hex(chans(a).map((v, i) => lerp(v, q[i], t))); };
const apart = (a: number, b: number) => { const q = chans(b); return Math.hypot(...chans(a).map((v, i) => v - q[i])); };

function inkOn(bg: number, look: Look) {
  const own = [look.body, look.column, look.underside, look.lower, look.fascia, look.header, look.accent];
  const light = own.filter((c) => lum(c) > 0.7 && Math.max(...chans(c)) - Math.min(...chans(c)) < 40)[0] ?? WHITE;
  if (lum(bg) < 0.45) return light;
  let best = own[0];
  for (const c of own) if (contrast(c, bg) > contrast(best, bg)) best = c;
  return contrast(best, bg) > 3 ? best : INK;
}
function second(bg: number, look: Look, avoid: number) {
  for (const c of [look.header, look.stripe, look.fascia, look.lower, look.accent]) if (apart(c, bg) > 90 && apart(c, avoid) > 90) return c;
  return mix(bg, avoid, 0.5);
}
function retint(base: number, c: number): [number, number] {
  const b = chans(base).map(lin), r = chans(c).map((v, i) => lin(v) / b[i]);
  const k = Math.min(1.9, Math.max(1, ...r));
  return [hex(r.map((v) => 255 * Math.pow(Math.min(1, v / k), 1 / 2.2))), k];
}
const lift = (c: number) => (lum(c) < 0.02 ? 1.9 : 1);


class Face {
  k: Kit; O: V; U: V; W: V; N: V; c = 0xffffff; b = 1;
  constructor(k: Kit, O: V, U: V, W: V) { this.k = k; this.O = O; this.U = U; this.W = W; this.N = cross(U, W); }
  on(k: Kit) { return new Face(k, this.O, this.U, this.W); }
  sub(u: number, v: number, o: number, turn = 0) {
    return new Face(this.k, this.p(u, v, o), this.d(Math.cos(turn), 0, -Math.sin(turn)), this.W);
  }
  paint(id: string, c = 0xffffff, b = 1, wear = 0.08) { this.c = c; this.b = b; this.k.paint(id, c, b, id === 'lamp' || id === 'beacon' ? 1 : wear); return this; }
  matte(c: number, b = 1) { return this.paint('matte', c, b, 0.05); }
  p(u: number, v: number, o: number): V {
    const { O, U, W, N } = this;
    return [O[0] + U[0] * u + W[0] * v + N[0] * o, O[1] + U[1] * u + W[1] * v + N[1] * o, O[2] + U[2] * u + W[2] * v + N[2] * o];
  }
  d(u: number, v: number, o: number): V {
    const { U, W, N } = this;
    return [U[0] * u + W[0] * v + N[0] * o, U[1] * u + W[1] * v + N[1] * o, U[2] * u + W[2] * v + N[2] * o];
  }
  vert(u: number, v: number, o: number, nu: number, nv: number, no: number, s = 1, tu = u, tv = v) {
    const p = this.p(u, v, o), n = this.d(nu, nv, no);
    this.k.shade(this.c, this.b * s);
    return this.k.v(p[0], p[1], p[2], n[0], n[1], n[2], tu, tv);
  }
  rect(u0: number, v0: number, u1: number, v1: number, o: number, lo = 1, hi = 1) {
    const i = this.vert(u0, v0, o, 0, 0, 1, lo);
    this.vert(u1, v0, o, 0, 0, 1, lo); this.vert(u1, v1, o, 0, 0, 1, hi); this.vert(u0, v1, o, 0, 0, 1, hi);
    this.k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
    this.k.shade(this.c, this.b);
  }
  tile(u: number, v: number, w: number, h: number, o: number) { this.rect(u - w / 2, v - h / 2, u + w / 2, v + h / 2, o); }
  quad(a: V, b: V, c: V, d: V, t: V) {
    const n = this.d(t[0], t[1], t[2]);
    this.k.faceTo(this.p(a[0], a[1], a[2]), this.p(b[0], b[1], b[2]), this.p(c[0], c[1], c[2]), this.p(d[0], d[1], d[2]), n[0], n[1], n[2]);
  }
  shape(pts: P2[], o: number) {
    const i = this.k.n;
    for (const [u, v] of pts) this.vert(u, v, o, 0, 0, 1);
    for (const [a, b, c] of capOf(pts)) this.k.idx.push(i + a, i + b, i + c);
  }
  fan(pts: P2[], o: number) {
    const q = area(pts) < 0 ? [...pts].reverse() : pts, i = this.k.n;
    for (const [u, v] of q) this.vert(u, v, o, 0, 0, 1);
    for (let j = 1; j < q.length - 1; j++) this.k.idx.push(i, i + j, i + j + 1);
  }
  disc(u: number, v: number, r: number, o: number, seg = 12) { this.fan(circle(u, v, r, seg), o); }
  ring(u: number, v: number, r0: number, r1: number, o: number, seg = 16, a0 = 0, a1 = Math.PI * 2) {
    const i = this.k.n;
    for (let j = 0; j <= seg; j++) {
      const a = lerp(a0, a1, j / seg), c = Math.cos(a), s = Math.sin(a);
      this.vert(u + c * r0, v + s * r0, o, 0, 0, 1); this.vert(u + c * r1, v + s * r1, o, 0, 0, 1);
      if (j) { const e = i + j * 2; this.k.idx.push(e - 2, e - 1, e + 1, e - 2, e + 1, e); }
    }
  }
  walls(pts: P2[], o0: number, o1: number, s0 = 1, s1 = 1, inset = 0, mid?: P2) {
    const q = area(pts) < 0 ? [...pts].reverse() : pts, m = q.length;
    const E = q.map((a, j) => { const b = q[(j + 1) % m], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, (a[0] - b[0]) / l, l]; });
    const c = mid ?? [q.reduce((s, a) => s + a[0], 0) / m, q.reduce((s, a) => s + a[1], 0) / m];
    const blend = (a: number[], b: number[]) => {
      if (a[0] * b[0] + a[1] * b[1] < 0.64) return a;
      const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l];
    };
    const tilt = inset ? inset / Math.hypot(inset, o1 - o0) : 0, flat = Math.sqrt(1 - tilt * tilt);
    let run = 0;
    for (let j = 0; j < m; j++) {
      const e = E[j], a = q[j], b = q[(j + 1) % m], na = blend(e, E[(j + m - 1) % m]), nb = blend(e, E[(j + 1) % m]);
      const top = (p: P2) => inset ? shrink(p, c, inset) : p;
      const A = top(a), B = top(b);
      const i = this.vert(a[0], a[1], o0, na[0] * flat, na[1] * flat, tilt, s0, run, o0);
      this.vert(b[0], b[1], o0, nb[0] * flat, nb[1] * flat, tilt, s0, run + e[2], o0);
      this.vert(B[0], B[1], o1, nb[0] * flat, nb[1] * flat, tilt, s1, run + e[2], o1);
      this.vert(A[0], A[1], o1, na[0] * flat, na[1] * flat, tilt, s1, run, o1);
      this.k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
      run += e[2];
    }
    this.k.shade(this.c, this.b);
  }
  pad(u: number, v: number, w: number, h: number, o0: number, o1: number, r = 0, seg = 2, bevel = 0) {
    const pts = r > 0 ? rrect(u, v, w, h, r, seg) : [[u - w / 2, v - h / 2], [u + w / 2, v - h / 2], [u + w / 2, v + h / 2], [u - w / 2, v + h / 2]];
    this.walls(pts, o0, o1, 0.8, 1, bevel, [u, v]);
    this.fan(bevel ? pts.map((p) => shrink(p, [u, v], bevel)) : pts, o1);
  }
  boss(u: number, v: number, r: number, o0: number, o1: number, seg = 10, r1 = r) {
    const i = this.k.n, t = (r - r1) / (o1 - o0), l = Math.hypot(1, t);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      this.vert(u + c * r, v + s * r, o0, c / l, s / l, t / l, 0.85, a * r, 0);
      this.vert(u + c * r1, v + s * r1, o1, c / l, s / l, t / l, 1, a * r, o1 - o0);
      if (j) { const e = i + j * 2; this.k.idx.push(e - 2, e, e + 1, e - 2, e + 1, e - 1); }
    }
    this.k.shade(this.c, this.b);
    if (r1 > 0) this.disc(u, v, r1, o1, seg);
  }
  hose(st: number[][], seg = 8, capEnd = false, capStart = false, sq = 1) {
    const m = st.length, i0 = this.k.n, rings: V[][] = [], dirs: V[] = [];
    let run = 0;
    for (let j = 0; j < m; j++) {
      const a = st[Math.max(0, j - 1)], b = st[Math.min(m - 1, j + 1)], s = st[j];
      const T = norm(sub(b, a));
      let X = mad([1, 0, 0], T, -T[0]);
      X = norm(Math.hypot(X[0], X[1], X[2]) < 0.2 ? cross([0, 1, 0], T) : X);
      const Y = cross(T, X), ra = s[3], rb = s[4] ?? s[3];
      if (j) run += Math.hypot(...sub(s, st[j - 1]));
      const ring: V[] = [];
      for (let e = 0; e <= seg; e++) {
        const an = ((e + (sq < 1 ? 0.5 : 0)) / seg) * Math.PI * 2, c = Math.cos(an), n = Math.sin(an);
        const sc = Math.sign(c) * Math.pow(Math.abs(c), sq), sn = Math.sign(n) * Math.pow(Math.abs(n), sq);
        const p = mad(mad(s, X, sc * ra), Y, sn * rb), q = norm(mad(X.map((x) => x * c * rb), Y, n * ra));
        ring.push(p);
        this.vert(p[0], p[1], p[2], q[0], q[1], q[2], 1, run, an * ra);
      }
      rings.push(ring); dirs.push(T);
      if (j) for (let e = 0; e < seg; e++) {
        const p0 = i0 + (j - 1) * (seg + 1) + e, p1 = p0 + seg + 1;
        this.k.idx.push(p0, p0 + 1, p1 + 1, p0, p1 + 1, p1);
      }
    }
    const cap = (j: number, g: number) => {
      const T = dirs[j].map((x) => x * g), i = this.k.n;
      for (let e = 0; e < seg; e++) { const p = rings[j][e]; this.vert(p[0], p[1], p[2], T[0], T[1], T[2], 1, p[0], p[1]); }
      for (let e = 1; e < seg - 1; e++) if (g > 0) this.k.idx.push(i, i + e, i + e + 1); else this.k.idx.push(i, i + e + 1, i + e);
    };
    if (capStart) cap(0, -1);
    if (capEnd) cap(m - 1, 1);
  }
  slab(u0: number, v0: number, u1: number, v1: number, o0: number, o1: number, back = false) {
    this.rect(u0, v0, u1, v1, o1);
    this.walls([[u0, v0], [u1, v0], [u1, v1], [u0, v1]], o0, o1);
    if (back) this.quad([u0, v0, o0], [u1, v0, o0], [u1, v1, o0], [u0, v1, o0], [0, 0, -1]);
  }
}

const area = (p: P2[]) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2;
const circle = (u: number, v: number, r: number, seg: number): P2[] => Array.from({ length: seg }, (_, i) => [u + r * Math.cos((i / seg) * 2 * Math.PI), v + r * Math.sin((i / seg) * 2 * Math.PI)]);
function shrink(p: P2, c: P2, d: number): P2 {
  const x = p[0] - c[0], y = p[1] - c[1];
  return [c[0] + Math.sign(x) * Math.max(0, Math.abs(x) - d), c[1] + Math.sign(y) * Math.max(0, Math.abs(y) - d)];
}
function rrect(u: number, v: number, w: number, h: number, r: number, seg = 2): P2[] {
  const out: P2[] = [], a = w / 2 - r, b = h / 2 - r;
  [[a, b], [-a, b], [-a, -b], [a, -b]].forEach(([x, y], q) => {
    for (let i = 0; i <= seg; i++) { const t = ((q + i / seg) * Math.PI) / 2; out.push([u + x + r * Math.cos(t), v + y + r * Math.sin(t)]); }
  });
  return out;
}

const axis = (k: Kit, x: number, y: number, z: number): V => [x * k.cs + z * k.sn, y, -x * k.sn + z * k.cs];
const faceAt = (k: Kit, x: number, z: number, nx: number, nz: number) => new Face(k, k.P(x, 0, z), axis(k, nz, 0, -nx), [0, 1, 0]);
const planAt = (k: Kit, x: number, z: number) => new Face(k, k.P(x, 0, z), axis(k, 1, 0, 0), axis(k, 0, 0, -1));

const block = (k: Kit, x: number, y: number, z: number, w: number, h: number, d: number, bottom = false) => k.bevel(x, y, z, w, h, d, 0, bottom);

function curve(c: V[], per: number[]): V[] {
  const out: V[] = [];
  for (let i = 0; i < c.length - 1; i++) {
    const p0 = c[Math.max(0, i - 1)], p1 = c[i], p2 = c[i + 1], p3 = c[Math.min(c.length - 1, i + 2)], n = per[i] ?? 3;
    for (let j = 0; j < n; j++) {
      const t = j / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1, 2].map((a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3)));
    }
  }
  out.push(c[c.length - 1]);
  return out;
}


const arc = (x: number, y: number, rx: number, ry: number, a0: number, a1: number, n = 8): P2[] =>
  Array.from({ length: n + 1 }, (_, i) => { const a = (lerp(a0, a1, i / n) * Math.PI) / 180; return [x + rx * Math.cos(a), y + ry * Math.sin(a)]; });
const G: Record<string, [number, ...P2[][]]> = {
  A: [0.8, [[0, 0], [0.4, 1], [0.8, 0]], [[0.14, 0.32], [0.66, 0.32]]],
  B: [0.66, [[0, 0], [0, 1], ...arc(0.38, 0.765, 0.24, 0.235, 90, -90, 5), [0, 0.53]], [[0.38, 0.53], ...arc(0.4, 0.265, 0.26, 0.265, 90, -90, 5), [0, 0]]],
  C: [0.8, arc(0.45, 0.5, 0.45, 0.5, 42, 318, 11)],
  D: [0.72, [[0, 0], [0, 1], ...arc(0.28, 0.5, 0.44, 0.5, 90, -90, 8), [0, 0]]],
  E: [0.56, [[0.56, 1], [0, 1], [0, 0], [0.56, 0]], [[0, 0.5], [0.48, 0.5]]],
  F: [0.54, [[0.54, 1], [0, 1], [0, 0]], [[0, 0.48], [0.46, 0.48]]],
  G: [0.86, [...arc(0.45, 0.5, 0.45, 0.5, 42, 360, 11), [0.9, 0.45], [0.5, 0.45]]],
  H: [0.66, [[0, 0], [0, 1]], [[0.66, 0], [0.66, 1]], [[0, 0.5], [0.66, 0.5]]],
  I: [0, [[0, 0], [0, 1]]],
  J: [0.46, [[0.46, 1], ...arc(0.23, 0.25, 0.23, 0.25, 0, -170, 5)]],
  K: [0.66, [[0, 0], [0, 1]], [[0.64, 1], [0.04, 0.42]], [[0.22, 0.6], [0.68, 0]]],
  L: [0.52, [[0, 1], [0, 0], [0.52, 0]]],
  M: [0.9, [[0, 0], [0, 1], [0.45, 0.25], [0.9, 1], [0.9, 0]]],
  N: [0.68, [[0, 0], [0, 1], [0.68, 0], [0.68, 1]]],
  O: [0.9, arc(0.45, 0.5, 0.45, 0.5, 0, 360, 14)],
  P: [0.62, [[0, 0], [0, 1], ...arc(0.34, 0.72, 0.28, 0.28, 90, -90, 6), [0, 0.44]]],
  Q: [0.9, arc(0.45, 0.5, 0.45, 0.5, 0, 360, 14), [[0.55, 0.25], [0.92, -0.05]]],
  R: [0.66, [[0, 0], [0, 1], ...arc(0.36, 0.73, 0.27, 0.27, 90, -90, 6), [0, 0.46]], [[0.36, 0.46], [0.66, 0]]],
  S: [0.62, [...arc(0.31, 0.75, 0.29, 0.25, 25, 270, 7), ...arc(0.31, 0.25, 0.31, 0.25, 90, -155, 7).slice(1)]],
  T: [0.7, [[0, 1], [0.7, 1]], [[0.35, 1], [0.35, 0]]],
  U: [0.66, [[0, 1], ...arc(0.33, 0.33, 0.33, 0.33, 180, 360, 7), [0.66, 1]]],
  V: [0.78, [[0, 1], [0.39, 0], [0.78, 1]]],
  W: [1.15, [[0, 1], [0.28, 0], [0.575, 0.9], [0.87, 0], [1.15, 1]]],
  X: [0.72, [[0, 0], [0.72, 1]], [[0, 1], [0.72, 0]]],
  Y: [0.72, [[0, 1], [0.36, 0.48], [0.72, 1]], [[0.36, 0.48], [0.36, 0]]],
  Z: [0.64, [[0, 1], [0.64, 1], [0, 0], [0.64, 0]]],
  '&': [0.7, [[0.7, 0], ...arc(0.3, 0.8, 0.18, 0.2, -50, 230, 6), ...arc(0.28, 0.27, 0.28, 0.27, 70, 320, 7), [0.7, 0.45]]],
  $: [0.62, [...arc(0.31, 0.75, 0.29, 0.25, 25, 270, 5), ...arc(0.31, 0.25, 0.31, 0.25, 90, -155, 5).slice(1)], [[0.31, -0.15], [0.31, 1.15]]],
  '-': [0.36, [[0, 0.45], [0.36, 0.45]]],
  "'": [0, [[0, 1], [0, 0.7]]],
  '.': [0, [[0, 0], [0, 0.12]]],
  '0': [0.56, [...arc(0.28, 0.72, 0.28, 0.28, 0, 180, 5), ...arc(0.28, 0.28, 0.28, 0.28, 180, 360, 5), [0.56, 0.72]]],
  '1': [0.3, [[0, 0.78], [0.3, 1], [0.3, 0]]],
  '2': [0.56, [...arc(0.28, 0.72, 0.28, 0.28, 165, -35, 6), [0, 0], [0.58, 0]]],
  '3': [0.56, [...arc(0.27, 0.765, 0.26, 0.235, 160, -90, 6), [0.18, 0.53]], [...arc(0.28, 0.265, 0.28, 0.265, 90, -160, 6)]],
  '4': [0.64, [[0.48, 0], [0.48, 1], [0, 0.3], [0.66, 0.3]]],
  '5': [0.56, [[0.52, 1], [0.06, 1], [0.03, 0.52], ...arc(0.27, 0.32, 0.29, 0.32, 140, -155, 8)]],
  '6': [0.56, [...arc(0.3, 0.55, 0.3, 0.45, 50, 180, 5), ...arc(0.28, 0.3, 0.28, 0.3, 180, 540, 10)]],
  '7': [0.56, [[0, 1], [0.56, 1], [0.16, 0]]],
  '8': [0.58, arc(0.29, 0.765, 0.25, 0.235, 0, 360, 10), arc(0.29, 0.265, 0.29, 0.265, 0, 360, 10)],
  '9': [0.56, [...arc(0.26, 0.45, 0.3, 0.45, 230, 360, 5), ...arc(0.28, 0.7, 0.28, 0.3, 0, 360, 10)]],
};

const dir2 = (a: P2, b: P2) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
function stroke(f: Face, pts: P2[], w: number, o: number) {
  const dir = dir2, h = w / 2;
  for (let j = 1; j < pts.length - 1; j++) {
    const a = dir(pts[j - 1], pts[j]), b = dir(pts[j], pts[j + 1]);
    if (a[0] * b[0] + a[1] * b[1] < -0.3) { stroke(f, pts.slice(0, j + 1), w, o); stroke(f, pts.slice(j), w, o); return; }
  }
  const m = pts.length, i = f.k.n;
  const closed = m > 3 && Math.hypot(pts[0][0] - pts[m - 1][0], pts[0][1] - pts[m - 1][1]) < 1e-6;
  for (let j = 0; j < m; j++) {
    const a = j > 0 ? dir(pts[j - 1], pts[j]) : closed ? dir(pts[m - 2], pts[0]) : null;
    const b = j < m - 1 ? dir(pts[j], pts[j + 1]) : closed ? dir(pts[0], pts[1]) : null;
    const d0 = (a ?? b)!, d1 = (b ?? a)!;
    let nx = -(d0[1] + d1[1]), ny = d0[0] + d1[0];
    const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l;
    const s = h / Math.max(0.6, -nx * d1[1] + ny * d1[0]);
    const e = !a ? -h * 0.6 : !b ? h * 0.6 : 0, x = pts[j][0] + d1[0] * e, y = pts[j][1] + d1[1] * e;
    f.vert(x - nx * s, y - ny * s, o, 0, 0, 1); f.vert(x + nx * s, y + ny * s, o, 0, 0, 1);
    if (j) { const q = i + j * 2; f.k.idx.push(q - 2, q, q + 1, q - 2, q + 1, q - 1); }
  }
}

const glyphs = (s: string) => [...s.toUpperCase()].filter((c) => c === ' ' || G[c]);
function textWidth(s: string, h: number, wt = 0.22) {
  const g = glyphs(s), k = h * (1 - wt);
  return g.reduce((t, c) => t + (c === ' ' ? 0.45 * k : G[c][0] * k + wt * h), 0) + Math.max(0, g.length - 1) * 0.1 * h;
}
function text(f: Face, s: string, u: number, v: number, h: number, o: number, max = Infinity, wt = 0.22) {
  const full = textWidth(s, h, wt);
  if (full > max) h *= max / full;
  const w = wt * h, k = h - w;
  let x = u - textWidth(s, h, wt) / 2;
  for (const c of glyphs(s)) {
    if (c === ' ') { x += 0.45 * k + 0.1 * h; continue; }
    const [gw, ...strokes] = G[c];
    for (const st of strokes) stroke(f, st.map(([a, b]) => [x + w / 2 + a * k, v - k / 2 + b * k]), w, o);
    x += gw * k + w + 0.1 * h;
  }
}

function mark(f: Face, look: Look, u: number, v: number, r: number, o: number, bg: number, ink: number, layer = 'matte', seg = 24) {
  const ch = (look.ring ?? '').trim().charAt(0).toUpperCase();
  if (!ch) return;
  f.paint(layer, ink, 1, 0.03).disc(u, v, r, o, seg);
  f.paint(layer, bg, 1, 0.03);
  if (ch === 'K') {
    const at = (a: number, b: number): P2 => [u + a * r, v + b * r], rim = (d: number) => at(1.02 * Math.cos(d), 1.02 * Math.sin(d));
    f.shape([at(-0.44, 0.5), at(-0.09, 0.5), at(-0.09, -0.06), at(0.27, 0.5), at(0.68, 0.5), at(0.29, -0.1), rim(-0.74), rim(-0.96), rim(-1.17), at(-0.09, -0.2), at(-0.09, -0.76), at(-0.44, -0.76)], o + GAP);
  } else text(f, ch, u, v, r * 1.1, o + GAP, r * 1.15, 0.24);
}

const SEG = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];
function readout(f: Face, s: string, right: number, v: number, h: number, o: number) {
  const w = h * 0.52, t = h * 0.075, adv = h * 0.72, sl = h * 0.08;
  let x = right;
  const q = (a: number, b: number): P2 => [x + a + sl * (b / h), v + b];
  const seg = (x0: number, y0: number, x1: number, y1: number) => {
    const g = t * 0.1;
    if (y0 === y1) f.fan([q(x0 + g, y0), q(x0 + g + t, y0 - t), q(x1 - g - t, y0 - t), q(x1 - g, y0), q(x1 - g - t, y0 + t), q(x0 + g + t, y0 + t)], o);
    else f.fan([q(x0, y0 + g), q(x0 + t, y0 + g + t), q(x0 + t, y1 - g - t), q(x0, y1 - g), q(x0 - t, y1 - g - t), q(x0 - t, y0 + g + t)], o);
  };
  for (let i = s.length - 1; i >= 0; i--) {
    if (s[i] === '.') { x -= t * 2.6; f.fan([q(-t * 1.6, 0), q(t * 0.8, 0), q(t * 0.8, t * 2.4), q(-t * 1.6, t * 2.4)], o); continue; }
    x -= adv;
    const m = SEG[+s[i]] ?? 0, L = t, R = w - t, B = t, U = h - t, M = h / 2;
    if (m & 1) seg(L, U, R, U);
    if (m & 2) seg(R, M, R, U);
    if (m & 4) seg(R, B, R, M);
    if (m & 8) seg(L, B, R, B);
    if (m & 16) seg(L, B, L, M);
    if (m & 32) seg(L, M, L, U);
    if (m & 64) seg(L, M, R, M);
  }
}

function shortName(s: string, cost: number) {
  const price = (t: string) => glyphs(t).reduce((a, c) => a + (c === ' ' ? 0 : G[c].slice(1).reduce<number>((b, st) => b + (st as P2[]).length - 1, 0)), 0);
  const words = s.trim().split(/\s+/);
  let out = '';
  for (const w of words) { const next = out ? out + ' ' + w : w; if (price(next) > cost) break; out = next; }
  if (!out) for (const c of words[0]) { if (price(out + c) > cost) break; out += c; }
  return out;
}

const numberOf = (n: number) => String(Math.abs(Math.round(Number.isFinite(n) ? n : 0)) % 1000);


const HW = PUMP.w / 2, HD = PUMP.d / 2, TOP = PUMP.h;
const IN = HW - 0.15, OUT = HW - 0.045, UD = HD - 0.06;
const CAP0 = TOP - 0.3, CAPD = HD - 0.012;
const RISE = 0.1, SILL = 0.84 + RISE, HEAD = 1.64 + RISE, LOW = 0.185, FACE = 0.16;

export const HOSE_OUT = { x: UD + 0.028, y: CAP0 - 0.12, z: (IN + OUT) / 2 };

export function pump(p: Pens, look: Look, z: number, n: number): void {
  if (p.lod >= 1) return pumpFar(p, look, z);
  const k = p.solid, g = planAt(k, 0, z);
  const head = look.accent, headK = lift(head);

  for (const s of [-1, 1]) {
    const post = planAt(k, 0, z - s * (IN + OUT) / 2);
    const out = rrect(0, 0, UD * 2, OUT - IN, 0.035, 3);
    post.paint('painted', look.body, 1, 0.1);
    post.walls(out, 0.1, CAP0 * 0.45, 0.8, 1.02);
    post.walls(out, CAP0 * 0.45, CAP0 + 0.01, 1.02, 0.8);
    post.paint('steel', ALLOY, 0.9, 0.15).walls(rrect(0, 0, UD * 2 + 0.01, OUT - IN + 0.01, 0.04, 2), 0, 0.1, 0.75, 1);
  }
  const cab = (d: number): P2[] => [[-d, -IN - 0.01], [d, -IN - 0.01], [d, IN + 0.01], [-d, IN + 0.01]];
  g.matte(SLATE, 0.7).walls(cab(LOW - 0.02), 0, 0.08);
  g.paint('painted', look.lower, 1, 0.1).walls(cab(LOW), 0.08, SILL, 0.82, 1.02);
  g.paint('painted', head, headK, 0.06).walls(cab(FACE), SILL, HEAD + 0.03, 0.9, 1);
  g.fan(cab(FACE), HEAD + 0.03);

  const cap = rrect(0, 0, CAPD * 2, HW * 2, 0.09, 4), lid = rrect(0, 0, CAPD * 2 - 0.04, HW * 2 - 0.04, 0.07, 4);
  g.paint('lamp', look.header, 1, 0);
  g.walls(cap, CAP0, TOP - 0.025);
  g.paint('painted', look.header, 1, 0.06);
  loft(g, cap, TOP - 0.025, lid, TOP);
  g.paint('painted', look.header, 0.95, 0.1).fan(lid, TOP);
  g.paint('painted', look.underside, 0.8, 0.05);
  g.k.poly(cap.map(([a, b]) => g.p(a, b, CAP0)).reverse(), [0, -1, 0]);

  for (const s of [1, -1]) {
    const f = faceAt(p.trim, 0, z, s, 0), fine = p.fine ? f.on(p.fine) : undefined;
    f.on(k).paint('painted', head, headK, 0.06).quad([-IN - 0.01, SILL, LOW], [IN + 0.01, SILL, LOW], [IN + 0.01, SILL + 0.02, FACE], [-IN - 0.01, SILL + 0.02, FACE], [0, 1, 1]);
    header(f, look, numberOf(s > 0 ? n : n + 1));
    lowerDoor(f, fine, look);
    const up = f.sub(0, RISE, 0), upFine = fine?.sub(0, RISE, 0);
    paymentHead(up, upFine, look, Math.abs(Math.round(Number.isFinite(n) ? n : 0)) + (s > 0 ? 0 : 1));
    nozzle(up, upFine, look);
    f.paint('lamp', 0xfff6e8, 1, 0).quad([-0.3, CAP0 - GAP, 0.1], [0.3, CAP0 - GAP, 0.1], [0.3, CAP0 - GAP, 0.17], [-0.3, CAP0 - GAP, 0.17], [0, -1, 0]);
  }
  for (const s of [-1, 1]) {
    const f = faceAt(p.trim, 0, z, 0, s), o = OUT + GAP;
    f.matte(look.lower).tile(0, 1.45, 0.28, 0.4, o);
    const ink = inkOn(look.lower, look);
    f.matte(second(look.lower, look, ink)).fan([[-0.14, 1.25], [0.14, 1.25], [0.14, 1.4], [-0.14, 1.31]], o + GAP);
    f.matte(ink).fan([[-0.14, 1.33], [0.14, 1.42], [0.14, 1.445], [-0.14, 1.355]], o + GAP);
    if (p.fine) {
      const q = f.on(p.fine);
      mark(q, look, -0.04, 1.53, 0.075, o + GAP, look.lower, ink, 'matte', 16);
      q.matte(look.body, 0.6);
      for (const u of [-0.18, 0.18]) q.rect(u - 0.003, 0.12, u + 0.003, CAP0 - 0.02, o);
    }
  }
}

function loft(f: Face, a: P2[], o0: number, b: P2[], o1: number) {
  const m = a.length, i = f.k.n;
  for (let j = 0; j <= m; j++) {
    const A = a[j % m], B = b[j % m], P = a[(j + m - 1) % m], Q = a[(j + 1) % m];
    const tx = Q[0] - P[0], ty = Q[1] - P[1], l = Math.hypot(tx, ty) || 1;
    const inset = Math.hypot(A[0] - B[0], A[1] - B[1]), h = Math.hypot(inset, o1 - o0) || 1;
    const nu = (ty / l) * ((o1 - o0) / h), nv = (-tx / l) * ((o1 - o0) / h), no = inset / h;
    f.vert(A[0], A[1], o0, nu, nv, no, 1, j * 0.1, o0); f.vert(B[0], B[1], o1, nu, nv, no, 1, j * 0.1, o1);
    if (j) { const e = i + j * 2; f.k.idx.push(e - 2, e, e + 1, e - 2, e + 1, e - 1); }
  }
}

function header(f: Face, look: Look, num: string) {
  const o = CAPD + GAP, v = (CAP0 + TOP - 0.025) / 2, ink = inkOn(look.header, look), half = HW - 0.1;
  const nw = Math.min(0.2, textWidth(num, 0.13, 0.24));
  text(f.paint('lamp', ink, 1, 0), num, half - nw / 2, v, 0.13, o, 0.2, 0.24);
  const left = -half, right = half - nw - 0.06;
  let name = look.brand.trim();
  if (look.ring) {
    const ch = look.ring.trim().toUpperCase();
    if (name.toUpperCase().endsWith(' ' + ch)) name = name.slice(0, -ch.length).trim();
    name = shortName(name, num.length > 2 ? 30 : 46);
    const r = 0.112, gap = 0.035, room = right - left - 2 * r - gap;
    const tw = name ? Math.min(room, textWidth(name, 0.105)) : 0, x0 = (left + right) / 2 - (tw + (tw ? gap : 0) + 2 * r) / 2;
    if (tw) text(f.paint('lamp', ink, 1, 0), name, x0 + tw / 2, v, 0.105, o, room);
    mark(f, look, x0 + (tw ? tw + gap : 0) + r, v, r, o, look.header, ink, 'lamp');
  } else text(f.paint('lamp', ink, 1, 0), shortName(name, num.length > 2 ? 44 : 60), (left + right) / 2, v, 0.12, o, right - left);
}

function clipRect(pts: P2[], u0: number, v0: number, u1: number, v1: number): P2[] {
  for (const [a, lim, s] of [[0, u0, 1], [0, u1, -1], [1, v0, 1], [1, v1, -1]]) {
    const out: P2[] = [];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length], dp = (p[a] - lim) * s, dq = (q[a] - lim) * s;
      if (dp >= 0) out.push(p);
      if (dp * dq < 0) { const t = dp / (dp - dq); out.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)]); }
    });
    pts = out;
  }
  return pts;
}

function lowerDoor(f: Face, fine: Face | undefined, look: Look) {
  const u0 = -IN + 0.02, u1 = IN - 0.02, v0 = 0.11, v1 = SILL - 0.03, o = LOW + GAP;
  const ink = inkOn(look.lower, look), alt = second(look.lower, look, ink);
  const band = (a: number, b: number, c: number) => {
    f.matte(c);
    const N = 6, edge = (t: number, off: number): P2 => [lerp(-0.06, 0.4, t) + 0.05 * Math.sin(t * Math.PI) + off * lerp(1.2, 0.9, t), lerp(v1, v0, t)];
    for (let i = 0; i < N; i++) {
      const q = clipRect([edge(i / N, a), edge(i / N, b), edge((i + 1) / N, b), edge((i + 1) / N, a)], u0, v0, u1, v1);
      if (q.length > 2 && Math.abs(area(q)) > 1e-6) f.fan(q, o);
    }
  };
  band(0, 0.04, ink);
  band(0.07, 0.24, alt);
  band(0.27, 0.295, ink);
  mark(f, look, -0.04, 0.24, 0.085, o, look.lower, ink, 'matte', 18);
  if (!fine) return;
  fine.matte(look.lower, 0.4);
  fine.rect(u0 - 0.008, v0 - 0.008, u1 + 0.008, v0 - 0.002, o); fine.rect(u0 - 0.008, v1 + 0.002, u1 + 0.008, v1 + 0.008, o);
  fine.rect(u0 - 0.008, v0, u0 - 0.002, v1, o); fine.rect(u1 + 0.002, v0, u1 + 0.008, v1, o);
  fine.paint('steel', CHROME, 1, 0.1).boss(-0.3, v1 - 0.04, 0.014, LOW, LOW + 0.012, 8);
  fine.matte(INK).tile(-0.3, v1 - 0.04, 0.004, 0.014, LOW + 0.012 + GAP);
}

const SALES = [['32.90', '10.000'], ['41.27', '12.544'], ['25.00', '7.599'], ['54.63', '16.605']];
const GRADES: [string, string][] = [['87', '3.299'], ['89', '3.699'], ['93', '4.099']];

function paymentHead(f: Face, fine: Face | undefined, look: Look, seed: number) {
  const head = look.accent, dark = lum(head) < 0.2;
  const panel = dark ? mix(head, 0x80868e, 0.22) : mix(head, 0x202428, 0.12), bezel = dark ? 0x5a5f66 : 0x3a3d42;
  const c = 0.11;
  const lcd = 0xc9d6cf, lcdInk = 0x23282c;

  f.matte(panel).pad(c, 1.25, 0.56, 0.72, FACE, FACE + 0.012, 0.03, 2, 0.006);
  const o1 = FACE + 0.012, o2 = o1 + GAP, o3 = o2 + GAP;
  f.matte(bezel).pad(c, 1.505, 0.3, 0.17, o1, o1 + 0.01, 0.015, 1);
  f.paint('beacon', lcd, 0.75, 0).tile(c, 1.505, 0.27, 0.142, o1 + 0.01 + GAP);
  f.paint('glass', 0xffffff, 1, 0).tile(c, 1.315, 0.3, 0.19, o2);
  f.paint('beacon', 0x8fb4d8, 0.6, 0).tile(c, 1.315, 0.26, 0.155, o3);
  f.paint('steel', ALLOY, 1, 0.08).pad(c - 0.07, 1.135, 0.12, 0.12, o1, o1 + 0.014);
  f.matte(bezel).pad(c + 0.1, 1.15, 0.11, 0.09, o1, o1 + 0.035, 0.012, 1, 0.006);
  f.matte(0x1e2022).tile(c + 0.1, 1.145, 0.075, 0.012, o1 + 0.035 + GAP);
  f.matte(bezel).pad(c - 0.205, 1.135, 0.09, 0.07, o1, o1 + 0.02);
  GRADES.forEach((_, i) => {
    const u = c + (i - 1) * 0.165;
    f.paint('beacon', lcd, 0.7, 0).tile(u, 1.035, 0.12, 0.04, o2);
    f.matte(0x26282c, 1.3).pad(u, 0.955, 0.1, 0.095, o1, o1 + 0.018);
    f.paint('lamp', YELLOW, 1, 0).tile(u, 0.955, 0.074, 0.07, o1 + 0.018 + GAP);
  });

  if (!fine) {
    f.matte(mix(lcd, lcdInk, 0.6));
    f.tile(c + 0.04, 1.538, 0.14, 0.036, o1 + 0.01 + 2 * GAP); f.tile(c + 0.03, 1.471, 0.16, 0.036, o1 + 0.01 + 2 * GAP);
    f.matte(mix(YELLOW, lcdInk, 0.7));
    for (let i = 0; i < 3; i++) f.tile(c + (i - 1) * 0.165, 0.958, 0.052, 0.034, o1 + 0.018 + 2 * GAP);
    f.matte(0xd8dadc).tile(c - 0.07, 1.135, 0.1, 0.1, o1 + 0.014 + GAP);
    f.paint('beacon', look.lower, 0.8, 0).rect(c - 0.13, 1.2375, c + 0.13, 1.27, o3 + GAP);
    return;
  }
  const q = fine, [sale, gal] = SALES[seed % SALES.length];
  const lo = o1 + 0.01 + 2 * GAP;
  q.matte(lcdInk);
  readout(q, sale, c + 0.122, 1.515, 0.046, lo);
  readout(q, gal, c + 0.122, 1.448, 0.046, lo);
  text(q, '$', c - 0.11, 1.537, 0.03, lo);
  q.rect(c - 0.128, 1.503, c + 0.128, 1.506, lo);
  q.rect(c - 0.125, 1.462, c - 0.095, 1.47, lo); q.rect(c - 0.125, 1.474, c - 0.1, 1.482, lo);

  const so = o3 + GAP, ink = inkOn(look.lower, look);
  q.paint('beacon', look.lower, 0.8, 0).rect(c - 0.13, 1.2375, c + 0.13, 1.275, so);
  q.paint('beacon', 0xdfe8ee, 0.6, 0).rect(c - 0.13, 1.275, c + 0.13, 1.3925, so);
  mark(q, look, c - 0.07, 1.335, 0.04, so + GAP, 0xdfe8ee, look.lower, 'beacon', 14);
  q.paint('beacon', 0x4a5a6a, 0.8, 0);
  for (let i = 0; i < 3; i++) q.rect(c - 0.015, 1.355 - i * 0.025, c + (i === 2 ? 0.07 : 0.11), 1.367 - i * 0.025, so + GAP);
  q.paint('beacon', ink, 0.7, 0).tile(c, 1.256, 0.12, 0.01, so + GAP);
  for (const d of [-1, 1]) for (let i = 0; i < 4; i++) {
    const u = c + d * 0.18, v = 1.252 + i * 0.042;
    q.paint('steel', CHROME, 1, 0.05).pad(u, v, 0.026, 0.026, o1, o1 + 0.01);
  }
  const ko = o1 + 0.014;
  for (let r = 0; r < 4; r++) for (let i = 0; i < 4; i++) {
    const col = i < 3 ? 0xd8dadc : [STOP, YELLOW, 0x8a8e92, DIESEL][r];
    q.matte(col).pad(c - 0.112 + i * 0.028, 1.177 - r * 0.028, 0.021, 0.021, ko, ko + 0.006);
  }
  q.matte(bezel);
  q.slab(c - 0.135, 1.195, c - 0.005, 1.205, o1, o1 + 0.05);
  for (const u of [c - 0.135, c - 0.013]) q.slab(u, 1.11, u + 0.008, 1.195, o1, o1 + 0.04);
  q.paint('beacon', 0x40d070, 0.9, 0).tile(c + 0.1, 1.172, 0.06, 0.008, o1 + 0.035 + GAP);
  q.matte(0x26282c, 1.4).pad(c + 0.222, 1.15, 0.075, 0.075, o1, o1 + 0.012, 0.012, 2);
  q.paint('beacon', 0xdfe6ee, 0.7, 0);
  for (let i = 0; i < 3; i++) q.ring(c + 0.207, 1.15, 0.01 + i * 0.009, 0.014 + i * 0.009, o1 + 0.012 + GAP, 4, -0.8, 0.8);
  q.matte(0x1e2022).tile(c - 0.205, 1.13, 0.07, 0.01, o1 + 0.02 + GAP);
  q.matte(WHITE).tile(c - 0.205, 1.118, 0.055, 0.016, o1 + 0.02 + 2 * GAP);
  q.paint('steel', CHROME, 1, 0.05).boss(c + 0.235, 1.25, 0.016, o1, o1 + 0.01, 10, 0.013);
  q.matte(0x1e2022);
  for (let i = 0; i < 5; i++) q.tile(c - 0.215, 1.47 + i * 0.016, 0.06, 0.006, o2);
  q.matte(STOP).tile(c + 0.215, 1.52, 0.07, 0.05, o2);
  q.matte(WHITE).tile(c + 0.215, 1.52, 0.05, 0.008, o3); q.tile(c + 0.215, 1.535, 0.05, 0.006, o3);
  GRADES.forEach(([oct, price], i) => {
    const u = c + (i - 1) * 0.165;
    readout(q.matte(lcdInk), price, u + 0.048, 1.021, 0.028, o3);
    text(q.matte(0x26282c), oct, u, 0.958, 0.04, o1 + 0.018 + 2 * GAP, 0.064, 0.24);
  });
}

function nozzle(f: Face, fine: Face | undefined, look: Look) {
  const u = -0.305, o = FACE, top = CAP0 - RISE;
  const coat = [look.lower, look.header, look.fascia].find((c) => lum(c) > 0.03 && lum(c) < 0.7 && apart(c, look.accent) > 80) ?? RUBBER;
  f.matte(0x3c3f44).pad(u, 1.22, 0.19, 0.6, o, o + 0.01, 0.03, 2);
  f.matte(0x1c1d20, 0.6).fan(rrect(u, 1.27, 0.13, 0.4, 0.03, 2), o + 0.01 + GAP);
  f.matte(0x50545a).pad(u, 1.455, 0.16, 0.06, o + 0.01, o + 0.07, 0.02, 2, 0.008);
  for (const d of [-1, 1]) f.slab(u + d * 0.072 - 0.008, 1.33, u + d * 0.072 + 0.008, 1.43, o + 0.01, o + 0.05);

  const turn = 0.7, nu = u - 0.035, no = o + 0.018, n = f.sub(nu, 0, no, turn);
  const at = (v: number, d: number): V => [nu + Math.sin(turn) * d, v, no + Math.cos(turn) * d];
  n.paint('steel', CHROME, 1, 0.1).hose([[0, 1.43, -0.005, 0.012], [0, 1.405, 0.025, 0.012], [0, 1.37, 0.05, 0.013]], 6);
  n.matte(coat).hose([[0, 1.385, 0.042, 0.026, 0.022], [0, 1.36, 0.06, 0.04, 0.04], [0, 1.3, 0.085, 0.042, 0.046], [0, 1.255, 0.098, 0.034, 0.036], [0, 1.235, 0.102, 0.024, 0.026]], 8, true, true, 0.6);
  n.matte(coat, 0.8).hose([[0, 1.24, 0.106, 0.021, 0.022], [0, 1.15, 0.112, 0.02, 0.021], [0, 1.07, 0.108, 0.02, 0.02]], 6, false, false, 0.7);
  n.paint('steel', 0x7c8086, 1, 0.1).hose([[0, 1.27, 0.06, 0.014, 0.006], [0, 1.25, 0.03, 0.014, 0.006], [0, 1.1, 0.04, 0.014, 0.006], [0, 1.08, 0.095, 0.014, 0.006]], 4, false, false, 0.7);
  n.paint('steel', CHROME, 1, 0.1).hose([[0, 1.24, 0.08, 0.009, 0.005], [0, 1.12, 0.075, 0.009, 0.005]], 4);
  n.paint('steel', ALLOY, 1, 0.1).hose([[0, 1.08, 0.108, 0.026], [0, 1.035, 0.108, 0.022], [0, 1.015, 0.108, 0.017]], 8, false, true);

  const hu = -(IN + OUT) / 2, ho = UD + 0.028, hy = top - 0.09, end = at(1.025, 0.108);
  f.paint('steel', ALLOY, 1, 0.1).hose([[hu, hy + 0.03, UD - 0.01, 0.024], [hu, hy + 0.02, ho - 0.004, 0.024], [hu, hy - 0.03, ho, 0.021]], 6);
  const path = curve([
    [hu, hy - 0.02, ho], [hu - 0.01, hy - 0.35, ho + 0.04], [hu - 0.02, 0.95, 0.38], [hu + 0.0, 0.45, 0.43],
    [hu + 0.06, 0.2, 0.44], [hu + 0.19, 0.1, 0.42], [hu + 0.31, 0.2, 0.38], [hu + 0.32, 0.48, 0.34],
    [end[0] + 0.04, 0.78, end[2] + 0.03], end,
  ], [2, 2, 2, 3, 3, 3, 2, 2, 2]);
  f.paint('matte', RUBBER, 1, 0.1).hose(path.map((q) => [q[0], q[1], q[2], 0.017]), 6);

  if (!fine) return;
  const on = (y: number) => { const i = path.findIndex((q) => q[1] < y); const A = path[i - 1], B = path[i], t = (A[1] - y) / (A[1] - B[1]); return [0, 1, 2].map((a) => lerp(A[a], B[a], t)); };
  fine.paint('steel', CHROME, 1, 0.1).hose([[...on(hy - 0.3), 0.018], [...on(hy - 0.31), 0.024], [...on(hy - 0.4), 0.024], [...on(hy - 0.41), 0.018]], 8);
  fine.matte(WHITE, 0.9).tile(u, 1.585, 0.13, 0.08, o + GAP);
  fine.matte(STOP).tile(u, 1.612, 0.13, 0.024, o + 2 * GAP);
  fine.matte(SLATE);
  for (let i = 0; i < 3; i++) fine.tile(u, 1.588 - i * 0.014, 0.1, 0.006, o + 2 * GAP);
}

function pumpFar(p: Pens, look: Look, z: number) {
  const k = p.solid;
  k.paint('painted', look.body, 1, 0.1);
  for (const s of [-1, 1]) block(k, 0, 0, z + s * (IN + OUT) / 2, UD * 2, CAP0, OUT - IN);
  k.paint('painted', look.lower, 1, 0.1); block(k, 0, 0, z, LOW * 2, SILL, IN * 2);
  k.paint('painted', look.accent, lift(look.accent), 0.06); block(k, 0, SILL, z, FACE * 2, HEAD + 0.03 - SILL, IN * 2);
  k.paint('painted', look.header, 1, 0.06); block(k, 0, CAP0, z, CAPD * 2, TOP - CAP0, HW * 2, true);
  const ink = inkOn(look.header, look), alt = second(look.lower, look, inkOn(look.lower, look));
  for (const s of [1, -1]) {
    const f = faceAt(p.trim, 0, z, s, 0);
    f.paint('lamp', ink, 1, 0);
    if (look.ring) f.disc(0.12, (CAP0 + TOP) / 2, 0.11, CAPD + 0.01, 6); else f.tile(0, (CAP0 + TOP) / 2, 0.6, 0.1, CAPD + 0.01);
    f.paint('beacon', 0x8fb4d8, 0.6, 0).tile(0.11, 1.36 + RISE, 0.28, 0.3, FACE + 0.015);
    f.matte(alt).fan([[-0.04, SILL - 0.03], [0.17, SILL - 0.03], [IN - 0.02, 0.5], [IN - 0.02, 0.15]], LOW + 0.015);
    f.matte(RUBBER).rect(-0.5, 0.3, -0.46, CAP0 - 0.1, UD + 0.04);
  }
}


const SHAFT = 0.25, BASE = 0.4, BASEH = 1.2;

export function column(p: Pens, look: Look, z: number, top: number): void {
  const k = p.solid, kind = look.baseKind, slim = kind === 'metal', bh = Math.min(slim ? 0.8 : BASEH, top * 0.5);
  const [bt, bk] = kind === 'brick' ? retint(0x8a4632, look.columnBase) : [look.columnBase, lift(look.columnBase)];
  const layer = kind === 'brick' ? 'brick' : kind === 'stone' ? 'tinted' : 'painted';
  if (p.lod >= 1) {
    if (kind !== 'none') { k.paint(layer, bt, bk, 0.2); block(k, 0, 0, z, slim ? 0.56 : 0.76, bh, slim ? 0.56 : 0.76); }
    const y0 = kind === 'none' ? 0 : bh;
    k.paint('painted', look.column, 1, 0.1); block(k, 0, y0, z, SHAFT * 2, top - y0, SHAFT * 2);
    return;
  }
  const g = planAt(k, 0, z), y0 = kind === 'none' ? 0 : bh;
  const sq = (h: number, r = 0.02, seg = 1) => rrect(0, 0, h * 2, h * 2, r, seg);

  const shaft = sq(SHAFT, 0.025, 2), span = top - y0;
  g.paint('painted', look.column, 1, 0.1);
  const a = y0 + Math.min(0.6, span * 0.3), b = top - Math.min(0.6, span * 0.3);
  g.walls(shaft, y0, a, 0.8, 1); g.walls(shaft, a, b); g.walls(shaft, b, top, 1, 0.7);
  g.paint('painted', look.column, 0.8, 0.1);
  const col = sq(SHAFT + 0.03, 0.03);
  g.walls(col, top - 0.08, top);
  k.poly(col.map(([u, v]) => g.p(u, v, top - 0.08)).reverse(), [0, -1, 0]);

  if (kind === 'none') {
    g.paint('steel', ALLOY, 0.8, 0.2).walls(sq(SHAFT + 0.04, 0.02), 0, 0.03);
    g.fan(sq(SHAFT + 0.04, 0.02), 0.03);
  } else {
    const w = slim ? 0.275 : kind === 'stone' ? 0.365 : 0.375, ct = bh - 0.08;
    if (kind === 'stone') {
      g.paint('tinted', mix(look.columnBase, 0x6a6660, 0.5), 0.7, 0.2).walls(sq(w, 0.01), 0, ct);
      const rows = 6, rh = ct / rows;
      for (let s = 0; s < 4; s++) {
        const f = faceAt(k, 0, z, [1, 0, -1, 0][s], [0, 1, 0, -1][s]);
        for (let r = 0; r < rows; r++) {
          const cuts = (r + s) % 2 ? [-w, -0.12, 0.2, w] : [-w, -0.24, 0.1, w];
          for (let i = 0; i < 3; i++) {
            const t = ((r * 7 + i * 3 + s * 5) % 8) / 8, d = w + 0.01;
            const e0 = cuts[i] - (i === 0 ? 0.01 : -0.006), e1 = cuts[i + 1] + (i === 2 ? 0.01 : -0.006);
            f.paint('tinted', mix(look.columnBase, t > 0.5 ? 0x8a7a68 : 0xb0aaa0, t * 0.35), 0.9 + t * 0.2, 0.2);
            f.rect(e0, r * rh + 0.006, e1, (r + 1) * rh - 0.006, d, 0.85, 1.05);
          }
        }
      }
    } else {
      g.paint(layer, bt, bk, kind === 'brick' ? 0.2 : 0.15);
      g.walls(sq(w, 0.015), 0, ct * 0.4, 0.78, 1); g.walls(sq(w, 0.015), ct * 0.4, ct);
    }
    if (kind === 'metal') g.paint('steel', mix(look.columnBase, CHROME, 0.35), 1, 0.15); else g.paint('precast', 0xffffff, 1.05, 0.2);
    const outer = sq(slim ? 0.29 : BASE, 0.015), inner = sq(SHAFT, 0.015);
    g.walls(outer, ct, ct + 0.05);
    k.poly(outer.map(([u, v]) => g.p(u, v, ct)).reverse(), [0, -1, 0]);
    loft(g, outer, ct + 0.05, inner, bh);
    if (kind === 'metal') for (let s = 0; s < 4; s++) {
      const f = faceAt(p.trim, 0, z, [1, 0, -1, 0][s], [0, 1, 0, -1][s]);
      f.paint('painted', look.columnBase, bk * 0.5, 0.1).rect(-0.005, 0.02, 0.005, ct - 0.02, w + GAP);
      f.paint('steel', ALLOY, 0.8, 0.2).rect(-w + 0.015, 0, w - 0.015, 0.08, w + 2 * GAP);
    }
  }

  if (span > 1) for (let s = 0; s < 4; s++) {
    const f = faceAt(p.trim, 0, z, [1, 0, -1, 0][s], [0, 1, 0, -1][s]);
    if (s) f.paint('painted', look.column, 0.6, 0.1).rect(0.12, y0 + 0.02, 0.128, top - 0.1, SHAFT + GAP);
  }

  if (top - y0 < 0.6) return;
  const f = faceAt(p.trim, 0, z, 1, 0), v = Math.min(Math.max(1.45, y0 + 0.3), top - 0.3), o = SHAFT, u = -0.04;
  f.matte(YELLOW).pad(u, v, 0.2, 0.26, o, o + 0.07, 0.015, 1, 0.008);
  f.matte(INK).boss(u, v - 0.02, 0.05, o + 0.07, o + 0.085, 12);
  f.matte(STOP).boss(u, v - 0.02, 0.04, o + 0.085, o + 0.11, 12, 0.036);
  f.matte(STOP).tile(u, v + 0.085, 0.15, 0.04, o + 0.07 + GAP);
  f.matte(WHITE).tile(u, v + 0.085, 0.11, 0.012, o + 0.07 + 2 * GAP);
  f.paint('steel', ALLOY, 1, 0.15).hose([[u + 0.09, v, o + 0.02, 0.014], [0.17, v, o + 0.02, 0.014], [0.19, v + 0.02, o + 0.02, 0.014], [0.19, top - 0.08, o + 0.02, 0.014]], 6);
  if (top - v > 0.8) {
    const sv = v + 0.4, so = o;
    f.matte(WHITE).pad(u, sv, 0.3, 0.34, so, so + 0.01);
    f.matte(STOP).tile(u, sv + 0.11, 0.28, 0.1, so + 0.01 + GAP);
    text(f.matte(WHITE), 'STOP', u, sv + 0.11, 0.06, so + 0.01 + 2 * GAP, 0.24);
    f.matte(INK);
    for (let i = 0; i < 5; i++) f.rect(u - 0.12, sv + 0.02 - i * 0.038, u + (i === 4 ? 0.04 : 0.12), sv + 0.038 - i * 0.038, so + 0.01 + GAP);
  }
}


export function guard(p: Pens, look: Look, z: number): void {
  const k = p.solid, c = look.guard, X = 0.4, H = 0.95;
  const far = p.lod >= 1, ch = chans(c);
  const skin = Math.max(...ch) - Math.min(...ch) < 16 && lum(c) > 0.25 ? 'steel' : 'painted';
  if (look.guardKind === 'bollard') {
    for (const s of [-1, 1]) {
      const r = 0.085;
      k.paint(skin, c, 1, 0.15);
      if (far) { k.lathe(s * X, 0, z, [[r, 0], [r, H - 0.06], [0, H]], 5); continue; }
      k.lathe(s * X, 0, z, [[r, 0], [r, H - 0.09], [r * 0.93, H - 0.045], [r * 0.72, H - 0.015], [r * 0.38, H], [0, H]], 14);
      p.trim.paint(skin, c, 0.7, 0.25).lathe(s * X, 0, z, [[r + 0.012, 0], [r + 0.012, 0.06], [r, 0.075]], 14);
      p.trim.paint('matte', lum(c) > 0.5 ? INK : WHITE, 1, 0.1).lathe(s * X, 0, z, [[r + GAP, H - 0.24], [r + GAP, H - 0.17]], 14);
    }
    return;
  }
  const r = 0.05, R = 0.18, y = H - r, bend = far ? 1 : 5;
  const f = faceAt(k, 0, z, 1, 0), path: number[][] = [[0, 0, -X, r]];
  for (let i = 0; i <= bend; i++) { const a = (i / bend) * Math.PI / 2; path.push([0, y - R + R * Math.sin(a), -X + R - R * Math.cos(a), r]); }
  for (let i = bend; i >= 0; i--) { const a = (i / bend) * Math.PI / 2; path.push([0, y - R + R * Math.sin(a), X - R + R * Math.cos(a), r]); }
  path.push([0, 0, X, r]);
  f.paint(skin, c, 1, 0.15).hose(path, far ? 4 : 10);
  if (far) return;
  for (const s of [-1, 1]) {
    const g = planAt(k, s * X, z), plate = rrect(0, 0, 0.2, 0.2, 0.02, 1);
    g.paint(skin, c, 0.85, 0.25).walls(plate, 0, 0.016); g.fan(plate, 0.016);
    k.paint(skin, c, 0.9, 0.2).lathe(s * X, 0.016, z, [[r + 0.018, 0], [r + 0.018, 0.1], [r - 0.004, 0.115]], 10);
    const b = planAt(p.trim, s * X, z).paint('steel', ALLOY, 1, 0.2);
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) b.boss(i * 0.072, j * 0.072, 0.012, 0.016, 0.03, 4);
  }
}
