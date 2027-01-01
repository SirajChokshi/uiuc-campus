import { tintBytes } from '../../mesh.ts';
import { hash2 } from '../../util.ts';
import { iBeam, type Kit, type V } from '../kit.ts';
import { SHARED } from '../layers.ts';
import type { Sink } from '../types.ts';

export interface Fin { s: string; c: number; w?: number; k?: number }
export const fin = (s: string, c = 0xffffff, w = 0.45, k = 1): Fin => ({ s, c, w, k });

export const C = {
  galv: fin('steel', 0x9a9fa1, 0.14),
  frame: fin('steel', 0x7c8286, 0.28),
  dark: fin('painted', 0x34383b, 0.3),
  jacket: fin('steel', 0xb6babb, 0, 1),
  stainless: fin('steel', 0xb0b5b7, 0, 1.1),
  band: fin('steel', 0x6f7477, 0.14),
  yellow: fin('painted', 0xc4901c, 0.3),
  red: fin('industry_clad', 0x86403a, 0.45),
  white: fin('industry_clad', 0xc3c2bb, 0.45),
  beige: fin('industry_clad', 0xb3aa94, 0.5),
  grey: fin('industry_clad', 0x848b8e, 0.5),
  green: fin('industry_clad', 0x4a5d4e, 0.5),
  blue: fin('industry_clad', 0x3f5873, 0.5),
  concrete: fin('concrete', 0xebe6dc, 0.8),
  precast: fin('precast', 0xdcd8cf, 0.75),
  rubber: fin('matte', 0x262627, 0.4),
  hole: fin('matte', 0x121314, 0),
  grate: fin('steel', 0x63686a, 0.3),
  rust: fin('rust', 0xffffff, 0.8),
  wood: fin('timber', 0xe8e2d8, 0.6),
};

const TINTED = new Set(['steel', 'painted', 'industry_clad', 'industry_tank', 'sheetmetal', 'tinted']);
const varied = new Map<number, number>();
function weather(c: number, v: number) {
  const key = c * 8 + v;
  let o = varied.get(key);
  if (o === undefined) {
    let r = c >> 16, g = (c >> 8) & 255, b = c & 255;
    const mx = Math.max(r, g, b), cap = mx > 190 ? (190 + (mx - 190) * 0.35) / mx : 1;
    const val = cap * (0.93 + ((v * 5) % 8) * 0.018), warm = ((v % 4) - 1.5) * 0.022;
    r = r * val * (1 + warm); g = g * val; b = b * val * (1 - warm);
    o = (Math.min(255, Math.round(r)) << 16) | (Math.min(255, Math.round(g)) << 8) | Math.min(255, Math.round(b));
    varied.set(key, o);
  }
  return o;
}

export const TAU = Math.PI * 2;
const RUSTS = new Set(SHARED.flatMap((l, i) => (l.age === 'rust' ? [i] : [])));
const LAMP = SHARED.findIndex((l) => l.id === 'lamp'), PAINTED = SHARED.findIndex((l) => l.id === 'painted');
const cladKits = new WeakSet<Kit>();
const norm = (a: V): V => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const madd = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const unit = new Map<number, number[][]>();
const circle = (n: number) => unit.get(n) ?? (unit.set(n, Array.from({ length: n }, (_, i) => [Math.cos((i / n) * TAU), Math.sin((i / n) * TAU)])), unit.get(n)!);

export function bends(p: V[], r: number, n = 4): V[] {
  if (p.length < 3 || r <= 0) return p;
  const out: V[] = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = sub(p[i - 1], p[i]), b = sub(p[i + 1], p[i]), la = Math.hypot(a[0], a[1], a[2]), lb = Math.hypot(b[0], b[1], b[2]);
    if (la < 1e-4 || lb < 1e-4) continue;
    const t = Math.min(r, la * 0.48, lb * 0.48), A = madd(p[i], a, t / la), B = madd(p[i], b, t / lb);
    for (let k = 0; k <= n; k++) { const u = k / n; out.push(mix(mix(A, p[i], u), mix(p[i], B, u), u)); }
  }
  out.push(p[p.length - 1]);
  return out;
}

export class Rig {
  o: Sink;
  x: number; y: number; z: number; yaw: number; cs: number; sn: number;
  lv: number;
  private root: Rig = this;
  private used = new Map<Kit, number>();
  private fineKit: Kit | null = null;
  v: number;
  u0: number; v0: number;
  fineAt: number[] | null = null;
  ao = 2.2;
  floor = 0;

  constructor(o: Sink, x: number, y: number, z: number, yaw: number) {
    this.o = o; this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.cs = Math.cos(yaw); this.sn = Math.sin(yaw);
    this.lv = o.lod ? 0 : o.near ? 2 : 1;
    this.u0 = (x * 0.37) % 7; this.v0 = (z * 0.29) % 5;
    this.v = Math.floor(hash2(Math.round(x), Math.round(z), 5) * 8) & 7;
  }

  P(x: number, y: number, z: number): V { return [this.x + x * this.cs + z * this.sn, this.y + y, this.z - x * this.sn + z * this.cs]; }
  D(x: number, y: number, z: number): V { return [x * this.cs + z * this.sn, y, -x * this.sn + z * this.cs]; }
  g(x: number, z: number) { const p = this.P(x, 0, z); return this.o.big.t.at(p[0], p[2]) - this.y; }
  seg(n: number) { return this.lv === 2 ? n : this.lv === 1 ? Math.max(5, Math.round(n * 0.55)) : Math.max(5, Math.min(12, Math.round(n * 0.35))); }

  at(x: number, y: number, z: number, yaw = 0): Rig {
    const p = this.P(x, y, z), r = new Rig(this.o, p[0], p[1], p[2], this.yaw + yaw);
    r.root = this.root; r.v = this.v; r.fineAt = this.fineAt; r.floor = this.floor - y; r.ao = this.ao;
    return r;
  }

  private use(k: Kit, f: Fin, boost = 1): Kit {
    if (!this.root.used.has(k)) this.root.used.set(k, k.n);
    k.frame(this.x, this.y, this.z, this.yaw);
    k.u0 = this.u0; k.v0 = this.v0; k.chamfer = 0;
    if (f.s === 'industry_clad') cladKits.add(k); else cladKits.delete(k);
    const w = f.w ?? 0.4;
    return TINTED.has(f.s) ? k.paint(f.s, weather(f.c, this.v), (f.k ?? 1) * boost, f.s === 'steel' || f.s === 'painted' ? w : w + (this.v % 3) * 0.06) : k.paint(f.s, f.c, (f.k ?? 1) * boost, f.w ?? 0.45);
  }
  big(f: Fin, k = 1) { return this.use(this.o.big, f, k); }
  mid(f: Fin, k = 1) { return this.lv ? this.use(this.o.mid, f, k) : null; }
  fine(f: Fin, k = 1) {
    if (this.lv < 2) return null;
    const r = this.root;
    if (this.fineAt) return this.use(this.o.fine(this.fineAt[0], this.fineAt[1]), f, k);
    r.fineKit ??= this.o.fine(r.x, r.z);
    return this.use(r.fineKit, f, k);
  }
  flat(f: Fin, k = 1) { return this.use(this.o.flat, f, k); }
  part(x: number, y: number, z: number, yaw = 0) { const r = this.at(x, y, z, yaw); r.fineAt = [r.x, r.z]; return r; }
  tone(f: Fin, k = 1) { return tintBytes(TINTED.has(f.s) ? weather(f.c, this.v) : f.c, (f.k ?? 1) * k); }
  own(name: string, f: Fin, k = 1) { const kit = this.o.own(name); kit.frame(this.x, this.y, this.z, this.yaw); kit.u0 = kit.v0 = 0; return kit.paint(f.s, f.c, (f.k ?? 1) * k, f.w ?? 0); }

  done() {
    const lamp = LAMP;
    const y0 = this.y + this.floor;
    for (const [k, from] of this.used) {
      k.frame(0, 0, 0, 0); k.u0 = k.v0 = 0; k.chamfer = 0;
      if (!this.ao) continue;
      for (let i = from; i < k.n; i++) {
        const li = k.col[i * 4 + 3] >> 3;
        if (li === lamp || li === lamp + 1) continue;
        const h = (k.pos[i * 3 + 1] - y0) / this.ao, ny = k.nor[i * 3 + 1] / 127;
        const up = ny > 0.7, d = h < 1 ? 1 - Math.max(0, h) : 0;
        let s = 1 - d * (up ? 0.18 : 0.5);
        if (ny < -0.5) s *= 0.62; else if (ny < -0.1) s *= 0.8;
        if (s < 1) {
          k.col[i * 4] *= s; k.col[i * 4 + 1] *= s * (1 - d * 0.06); k.col[i * 4 + 2] *= s * (1 - d * 0.16);
          const w = k.col[i * 4 + 3] & 7;
          if (d > 0.2 && w) k.col[i * 4 + 3] = (li << 3) | Math.min(7, w + Math.round(d * (RUSTS.has(li) ? 1 : 2)));
        }
      }
    }
    this.used.clear();
  }

  box(k: Kit | null, x: number, y: number, z: number, w: number, h: number, d: number, bottom = false) {
    if (!k) return;
    const cut = this.floor + this.ao;
    if (this.ao && this.lv && y < cut - 0.8 && h > cut - y + 1.2 && w > 0.6 && d > 0.6) { k.box(x, y, z, w, cut - y, d, bottom); k.box(x, cut, z, w, y + h - cut, d); return; }
    k.box(x, y, z, w, h, d, bottom);
  }
  slab(k: Kit | null, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.04) {
    if (!k) return;
    if (this.ao && this.lv && y < this.floor + this.ao - 0.8 && h > this.floor + this.ao - y + 1.2) this.box(k, x, y, z, w, h, d, y > 0.3);
    else if (this.lv === 2 && Math.min(w, h, d) > r * 3) k.bevel(x, y, z, w, h, d, r, y > 0.3); else k.box(x, y, z, w, h, d, y > 0.3);
  }
  rod(k: Kit | null, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: number, n = 6) { k?.tube(this.P(x0, y0, z0), this.P(x1, y1, z1), r, n); }
  tube(k: Kit | null, a: V, b: V, r: number, n = 8, r1 = r) { if (k) this.plain(k); k?.tube(this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), r, n, r1); }
  beam(k: Kit | null, a: V, b: V, w: number, h = w) { k?.strut(this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), w, h); }
  bar(k: Kit | null, a: V, b: V, w: number, h = w) {
    if (!k) return;
    const A = this.P(a[0], a[1], a[2]), B = this.P(b[0], b[1], b[2]), Z = norm(sub(B, A));
    const X = norm(cross(Math.abs(Z[1]) > 0.95 ? [this.sn, 0, this.cs] : [0, 1, 0], Z)), Y = cross(Z, X);
    const q = (s: number, t: number, o: V) => madd(madd(o, X, (s * w) / 2), Y, (t * h) / 2);
    const sides: [V, number, number, number, number][] = [[X, 1, -1, 1, 1], [X.map((e) => -e), -1, -1, -1, 1], [Y, -1, 1, 1, 1], [Y.map((e) => -e), -1, -1, 1, -1]];
    for (const [n, s0, t0, s1, t1] of sides) k.faceTo(q(s0, t0, A), q(s1, t1, A), q(s1, t1, B), q(s0, t0, B), n[0], n[1], n[2]);
  }
  ibeam(k: Kit | null, a: V, b: V, h: number, w = h * 0.8, roll?: V) {
    if (!k) return;
    if (this.lv < 2) { this.beam(k, a, b, w, h); return; }
    const vert = Math.abs(b[0] - a[0]) + Math.abs(b[2] - a[2]) < 0.01;
    const up = roll ? this.D(roll[0], roll[1], roll[2]) : vert ? this.D(0, 0, 1) : undefined;
    k.extrude(iBeam(w, h, h * 0.09, h * 0.06), this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), { up, caps: !vert });
  }
  private plain(k: Kit) { if (cladKits.delete(k)) { k.layer = PAINTED; k.bias = Math.min(k.bias, 2); } }
  pipe(k: Kit | null, p: V[], r: number, n = 10, bend = r * 1.8, caps = false) {
    if (!k) return;
    this.plain(k);
    const s = this.seg(n), path = bends(p, bend, this.lv === 2 ? 4 : this.lv ? 2 : 1).map((q) => this.P(q[0], q[1], q[2]));
    k.sweep(circle(s), path, { smooth: true, caps, scale: r });
  }
  lathe(k: Kit | null, x: number, y: number, z: number, prof: number[][], n = 16) { k?.lathe(x, y, z, prof, this.seg(n)); }
  cyl(k: Kit | null, x: number, y: number, z: number, r: number, h: number, n = 12, r1 = r) { k?.cyl(x, y, z, r, r1, h, this.seg(n)); }
  drum(k: Kit | null, x: number, y: number, z: number, r: number, h: number, n = 24) {
    if (!k) return;
    const s = this.seg(n);
    if (h > 3.2 && this.ao && y < 0.6) { k.lathe(x, y, z, [[r, 0], [r, 0.8], [r, this.ao], [r, h]], s); } else k.cyl(x, y, z, r, r, h, s, false);
  }
  disc(k: Kit | null, c: V, n: V, r: number, seg = 12) {
    if (!k) return;
    const C0 = this.P(c[0], c[1], c[2]), N = norm(this.D(n[0], n[1], n[2]));
    const X = norm(cross(Math.abs(N[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], N)), Y = cross(N, X);
    k.poly(circle(this.seg(seg)).map(([u, v]) => madd(madd(C0, X, u * r), Y, v * r)), N);
  }
  vessel(k: Kit | null, x: number, y: number, z: number, len: number, r: number, n = 16, head = r * 0.4, axisX = true) {
    if (!k) return;
    const prof = this.lv ? [[0, 0], [0.55, 0.12], [0.85, 0.42], [1, 1]] : [[0, 0.3], [1, 1]];
    const pts: number[][] = [...prof.map(([a, b]) => [a * r, -len / 2 + b * head]), ...[...prof].reverse().map(([a, b]) => [a * r, len / 2 - b * head])];
    this.revolve(k, [x, y, z], axisX ? [1, 0, 0] : [0, 0, 1], pts, n);
  }
  revolve(k: Kit, c: V, axis: V, prof: number[][], n = 16) {
    this.plain(k);
    const Z = norm(axis), X = norm(cross(Math.abs(Z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], Z)), Y = cross(Z, X), ring = [...circle(this.seg(n)), [1, 0]];
    let run = 0;
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, t0] = prof[i], [r1, t1] = prof[i + 1], l = Math.hypot(r1 - r0, t1 - t0);
      if (l < 1e-5) continue;
      const nr = (t1 - t0) / l, nt = -(r1 - r0) / l, i0 = k.n;
      ring.forEach(([u, v], j) => {
        const R = madd(madd([0, 0, 0], X, u), Y, v), N = this.D(...(madd(madd([0, 0, 0], R, nr), Z, nt) as [number, number, number]));
        const A = this.P(...(madd(madd(c, Z, t0), R, r0) as [number, number, number])), B = this.P(...(madd(madd(c, Z, t1), R, r1) as [number, number, number]));
        const a = (j / (ring.length - 1)) * TAU * Math.max(r0, r1);
        k.v(A[0], A[1], A[2], N[0], N[1], N[2], a, run); k.v(B[0], B[1], B[2], N[0], N[1], N[2], a, run + l);
      });
      for (let j = 0; j < ring.length - 1; j++) { const a = i0 + j * 2; k.idx.push(a, a + 2, a + 3, a, a + 3, a + 1); }
      run += l;
    }
  }
  quad(k: Kit | null, a: V, b: V, c: V, d: V, n: V) {
    if (!k) return;
    const N = this.D(n[0], n[1], n[2]);
    k.faceTo(this.P(a[0], a[1], a[2]), this.P(b[0], b[1], b[2]), this.P(c[0], c[1], c[2]), this.P(d[0], d[1], d[2]), N[0], N[1], N[2]);
  }
  face(k: Kit | null, x: number, y: number, z: number, w: number, h: number, s = 1) {
    this.quad(k, [x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y + h, z], [x - w / 2, y + h, z], [0, 0, s]);
  }
  mesh(a: V, b: V, h: number, c = 0x9a9fa2) {
    const k = this.own('industry.mesh', fin('steel', c, 0), 1), l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const A = this.P(a[0], a[1], a[2]), B = this.P(b[0], b[1], b[2]);
    wire(k, A, B, h, l);
  }

   
  flange(c: V, dir: V, r: number, f: Fin = C.frame) {
    const k = this.fine(f);
    if (!k) return;
    const Z = norm(dir), t = Math.max(0.025, r * 0.22), R = r * 1.28 + 0.03;
    this.revolve(k, c, Z, [[r, -t], [R, -t], [R, t], [r, t]], 14);
    if (r < 0.12) return;
    const X = norm(cross(Math.abs(Z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], Z)), Y = cross(Z, X), n = Math.min(12, 6 + Math.round(r * 16));
    const b = this.fine(C.dark)!;
    for (let i = 0; i < n; i++) { const a = (i / n) * TAU, q = madd(madd(c, X, Math.cos(a) * (R + r) / 2), Y, Math.sin(a) * (R + r) / 2); this.bolt(b, q, Z, 0.012 + r * 0.05, t + 0.025); }
  }
  bolt(k: Kit, q: V, Z: V, r: number, l: number) {
    const W = norm(this.D(Z[0], Z[1], Z[2])), m = this.P(q[0], q[1], q[2]);
    k.pipe([madd(m, W, -l), madd(m, W, l)], r, 5, true);
  }
  valve(c: V, dir: V, r: number, up: V = [0, 1, 0], f: Fin = C.dark) {
    const k = this.mid(f);
    if (!k) return;
    const Z = norm(dir), U = norm(up), s = Math.max(0.08, Math.min(r, 0.4));
    this.revolve(k, c, Z, [[r, -s * 1.6], [s * 1.3, -s * 1.5], [s * 1.3, -s * 1.2], [s * 1.05, -s * 1.1], [s * 1.15, 0], [s * 1.05, s * 1.1], [s * 1.3, s * 1.2], [s * 1.3, s * 1.5], [r, s * 1.6]], 10);
    this.tube(k, c, madd(c, U, s * 2.2), s * 0.6, 8, s * 0.4);
    const top = madd(c, U, s * 3 + 0.12);
    this.tube(k, madd(c, U, s * 2), top, s * 0.12 + 0.01, 5);
    const w = this.mid(fin('painted', C.red.c, 0.28))!, R = 0.12 + s * 0.9;
    this.ring(w, top, U, R, 0.015 + s * 0.03);
    if (this.lv === 2) { const X = norm(cross(Math.abs(U[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], U)), Y = cross(U, X); this.tube(w, madd(top, X, -R), madd(top, X, R), 0.012, 4); this.tube(w, madd(top, Y, -R), madd(top, Y, R), 0.012, 4); }
  }
  ring(k: Kit | null, c: V, axis: V, R: number, r: number, n = 14) {
    if (!k) return;
    const Z = norm(axis), X = norm(cross(Math.abs(Z[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], Z)), Y = cross(Z, X), m = this.seg(n), p: V[] = [];
    for (let i = 0; i <= m; i++) { const a = (i / m) * TAU; p.push(this.P(...(madd(madd(c, X, Math.cos(a) * R), Y, Math.sin(a) * R) as [number, number, number]))); }
    k.sweep(circle(4), p, { smooth: true, scale: r, up: this.D(Z[0], Z[1], Z[2]) });
  }
  bands(p: V[], r: number, skip?: number[]) {
    if (this.lv < 2) return;
    const k = this.fine(C.band)!, [a, b] = p, d = sub(b, a), l = Math.hypot(d[0], d[1], d[2]);
    if (l < 0.5) return;
    for (let t = 0.45; t < l; t += 0.95) {
      const q = madd(a, d, t / l);
      if (skip && q[0] > skip[0] && q[0] < skip[1]) continue;
      this.tube(k, q, madd(q, d, 0.025 / l), r + 0.006, 12);
    }
  }
  rail(p: V[], f: Fin = C.yellow, h = 1.07, toe = true) {
    const k = this.mid(f);
    if (!k) return;
    for (let i = 0; i < p.length - 1; i++) {
      const a = p[i], b = p[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const lift = (q: V, d: number): V => [q[0], q[1] + d, q[2]];
      this.tube(k, lift(a, h), lift(b, h), 0.024, 5); this.tube(k, lift(a, h * 0.5), lift(b, h * 0.5), 0.02, 4);
      const n = Math.max(1, Math.ceil(l / 1.8));
      for (let j = i ? 1 : 0; j <= n; j++) { const q = mix(a, b, j / n); this.tube(k, q, lift(q, h), 0.024, 4); }
      if (toe && this.lv === 2) this.bar(k, lift(a, 0.05), lift(b, 0.05), 0.01, 0.1);
    }
  }
  stair(run: number, rise: number, w = 1, f: Fin = C.galv, rf: Fin = C.yellow) {
    const k = this.mid(f);
    if (!k) return;
    const n = Math.max(2, Math.round(rise / 0.19));
    for (const s of [-1, 1]) this.beam(k, [0, 0.02, (s * w) / 2], [run, rise, (s * w) / 2], 0.05, 0.22);
    const g = this.mid(C.grate)!;
    if (this.lv === 2) for (let i = 1; i < n; i++) { const t = i / n; this.box(g, run * t, rise * t, 0, Math.min(0.28, (run / n) * 1.1), 0.035, w - 0.04, true); }
    else this.beam(g, [0, 0.05, 0], [run, rise, 0], w - 0.05, 0.04);
    for (const s of [-1, 1]) this.rail([[0, 0.1, (s * w) / 2], [run, rise + 0.05, (s * w) / 2]], rf, 0.95, false);
  }
  ladder(h: number, f: Fin = C.galv, cage = h > 4.5) {
    const k = this.mid(f);
    if (!k) return;
    const z = 0.2, top = h + 1.05;
    for (const s of [-0.22, 0.22]) this.bar(k, [s, 0, z], [s, top, z], 0.065, 0.015);
    const r = this.fine(f);
    if (r) {
      for (let y = 0.3; y < h; y += 0.3) this.rod(r, -0.22, y, z, 0.22, y, z, 0.014, 4);
      for (let y = 1.2; y < h; y += 2.4) for (const s of [-0.22, 0.22]) this.bar(r, [s, y, 0], [s, y, z], 0.05, 0.02);
    }
    if (!cage) return;
    const R = 0.36, cz = z + 0.36, arc = (y: number): V[] => Array.from({ length: 9 }, (_, i) => { const a = -Math.PI * 0.25 + (i / 8) * Math.PI * 1.5; return [Math.cos(a) * R, y, cz + Math.sin(a) * R]; });
    for (let y = 2.4; y <= top; y += this.lv === 2 ? 1.2 : 2.4) { const a = arc(y); this.pipe(k, [[0.22, y, z], ...a.slice(1, 8), [-0.22, y, z]], 0.02, 4, 0); }
    for (const a of [0.1, 0.8, 1.57, 2.34, 3.04]) this.bar(k, [Math.cos(a) * R, 2.4, cz + Math.sin(a) * R], [Math.cos(a) * R, top, cz + Math.sin(a) * R], 0.045, 0.012);
  }
  deck(x: number, y: number, z: number, w: number, d: number, edges = 'nsew', rf: Fin = C.yellow, legs = true) {
    if (!this.lv) return;
    this.box(this.mid(C.grate), x, y - 0.04, z, w, 0.04, d, true);
    const kk = this.mid(C.frame)!;
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    for (const s of [z0, z1]) this.box(kk, x, y - 0.22, s, w, 0.22, 0.08, true);
    for (const s of [x0, x1]) this.box(kk, s, y - 0.22, z, 0.08, 0.22, d, true);
    if (legs) for (const a of [x0 + 0.08, x1 - 0.08]) for (const b of [z0 + 0.08, z1 - 0.08]) this.column(a, b, y - 0.22, 0.18);
    const E: Record<string, V[]> = { n: [[x0, y, z0], [x1, y, z0]], s: [[x0, y, z1], [x1, y, z1]], e: [[x1, y, z0], [x1, y, z1]], w: [[x0, y, z0], [x0, y, z1]] };
    for (const e of edges) this.rail(E[e], rf);
  }
  column(x: number, z: number, top: number, s = 0.28, f: Fin = C.frame, pier = 0.35) {
    const k = this.mid(f);
    if (!k) { this.box(this.big(f), x, 0, z, s, top, s); return; }
    if (pier > 0) this.box(this.mid(C.concrete), x, Math.min(-0.4, this.g(x, z) - 0.3), z, s + 0.24, pier - Math.min(-0.4, this.g(x, z) - 0.3), s + 0.24);
    this.ibeam(this.mid(f), [x, pier, z], [x, top, z], s);
    const b = this.fine(f);
    if (!b) return;
    this.box(b, x, pier, z, s + 0.1, 0.025, s + 0.1);
    const e = s / 2 + 0.025, d = this.fine(C.dark)!;
    for (const i of [-1, 1]) for (const j of [-1, 1]) this.rod(d, x + i * e, pier, z + j * e, x + i * e, pier + 0.07, z + j * e, 0.015, 5);
  }
  pad(x: number, z: number, w: number, d: number, h = 0.15) { const k = this.mid(C.concrete); if (k) this.slab(k, x, -0.8, z, w, h + 0.8, d, 0.03); }
  louvre(x: number, y: number, z: number, w: number, h: number, f: Fin) {
    const k = this.mid(fin('louver', f.c, 0.4), 0.85);
    if (!k) return;
    this.box(k, x, y, z, w, h, 0.03);
    const t = this.fine(f);
    if (!t) return;
    this.box(t, x, y + h, z + 0.02, w + 0.08, 0.04, 0.06, true); this.box(t, x, y - 0.04, z + 0.02, w + 0.08, 0.04, 0.06);
    for (const s of [-1, 1]) this.box(t, x + (s * (w + 0.04)) / 2, y, z + 0.02, 0.04, h, 0.06);
  }
  bollard(x: number, z: number, h = 1.05) {
    const k = this.mid(C.yellow);
    if (!k) return;
    k.lathe(x, -0.1, z, this.lv === 2 ? [[0.085, 0], [0.085, h], [0.06, h + 0.14], [0, h + 0.16]] : [[0.085, 0], [0.085, h + 0.12], [0, h + 0.12]], this.lv === 2 ? 10 : 5);
  }
  placard(x: number, y: number, z: number, s = 0.3) {
    const cols = [0x2d5fa8, 0xc23b30, 0xe3c23a, 0xeeeeee], off = [[-0.5, 0], [0, 0.5], [0.5, 0], [0, -0.5]];
    off.forEach(([a, b], i) => { const k = this.fine(fin('matte', cols[i], 0.1)); const cx = x + a * s * 0.5, cy = y + b * s * 0.5, q = s * 0.25; this.quad(k, [cx, cy - q, z], [cx + q, cy, z], [cx, cy + q, z], [cx - q, cy, z], [0, 0, 1]); });
  }
  lamp(x: number, y: number, z: number) {
    const k = this.mid(C.dark);
    if (!k) return;
    this.box(k, x, y, z, 0.5, 0.36, 0.16, true);
    this.face(this.mid(fin('lamp', 0xffe2b0, 0)), x, y + 0.04, z + 0.085, 0.42, 0.28);
  }
}

export function wire(k: Kit, A: V, B: V, h: number, l: number) {
  const n = norm([B[2] - A[2], 0, A[0] - B[0]]);
  k.layer = 0; k.u0 = k.v0 = 0;
  const i = k.v(A[0], A[1], A[2], n[0], 0, n[2], 0, 0);
  k.v(B[0], B[1], B[2], n[0], 0, n[2], l, 0); k.v(B[0], B[1] + h, B[2], n[0], 0, n[2], l, h); k.v(A[0], A[1] + h, A[2], n[0], 0, n[2], 0, h);
  k.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
}
