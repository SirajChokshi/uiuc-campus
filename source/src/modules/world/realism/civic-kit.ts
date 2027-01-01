
import { clamp, hash2, lerp } from '../util.ts';

export type V3 = [number, number, number];
export type P2 = [number, number];

export const F = {
  coat: 0, gloss: 1, galv: 2, steel: 3, concrete: 4, stone: 5, wood: 6, pole: 7, plastic: 8, rubber: 9,
  cloth: 10, glow: 11, beacon: 12, glass: 13, punched: 14, mesh: 15, iron: 16, bronze: 17, water: 18, led: 19, vinyl: 20,
} as const;
export type Fin = (typeof F)[keyof typeof F];

export interface Part { pos: Float32Array; nor: Int8Array; uv: Float32Array; col: Uint8Array; aux: Uint8Array; idx: Uint32Array }

export const TAU = Math.PI * 2;
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

export function bez(a: V3, b: V3, c: V3, d: V3, n = 10): V3[] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [0, 1, 2].map((k) => a[k] * w[0] + b[k] * w[1] + c[k] * w[2] + d[k] * w[3]) as V3;
  });
}
export function bend(p: V3[], r: number, n = 4): V3[] {
  const out: V3[] = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const a = sub(p[i - 1], p[i]), b = sub(p[i + 1], p[i]), k = Math.min(r, len(a) * 0.49, len(b) * 0.49);
    const s = add(p[i], mul(norm(a), k)), e = add(p[i], mul(norm(b), k));
    for (let j = 0; j <= n; j++) { const t = j / n; out.push(mix3(mix3(s, p[i], t), mix3(p[i], e, t), t)); }
  }
  out.push(p[p.length - 1]);
  return out;
}
export function round(p: P2[], r: number, n = 3): P2[] {
  if (r <= 0 || n < 1) return p;
  const out: P2[] = [];
  p.forEach((q, i) => {
    const a = p[(i + p.length - 1) % p.length], b = p[(i + 1) % p.length];
    const la = Math.hypot(a[0] - q[0], a[1] - q[1]), lb = Math.hypot(b[0] - q[0], b[1] - q[1]), k = Math.min(r, la * 0.45, lb * 0.45);
    const s = [q[0] + ((a[0] - q[0]) / la) * k, q[1] + ((a[1] - q[1]) / la) * k], e = [q[0] + ((b[0] - q[0]) / lb) * k, q[1] + ((b[1] - q[1]) / lb) * k];
    for (let j = 0; j <= n; j++) {
      const t = j / n, u = 1 - t;
      out.push([u * u * s[0] + 2 * u * t * q[0] + t * t * e[0], u * u * s[1] + 2 * u * t * q[1] + t * t * e[1]]);
    }
  });
  return out;
}
export const rect = (w: number, h: number, x = 0, y = 0): P2[] => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
export const ngon = (n: number, r: number, a0 = 0, x = 0, y = 0): P2[] => Array.from({ length: n }, (_, i) => [x + Math.cos(a0 + (i / n) * TAU) * r, y + Math.sin(a0 + (i / n) * TAU) * r]);

type M3 = number[];
const ID: M3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const mm = (a: M3, b: M3): M3 => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c]));

export interface LatheOpts { seg?: number; a0?: number; a1?: number;   flute?: [number, number]; sx?: number; sz?: number; crease?: number; inner?: boolean }

export class Kit {
  lod: number;
  marksOnly: boolean;
  signs: { key: string; c: number[] }[] = [];
  lamps: { at: V3; yaw: number; slot: number }[] = [];
  hi: boolean; mid: boolean;
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; aux: number[] = []; idx: number[] = [];
  private o: V3 = [0, 0, 0]; private m: M3 = ID; private k = 1;
  private fin: number = F.coat; private rgb = [128, 128, 128];
  ao = 1; wear = 0;
  private du = 0; private dv = 0; private parts = 0; private seed = 0;

  constructor(lod: number, marksOnly = false) { this.lod = lod; this.hi = lod === 0; this.mid = lod < 2; this.marksOnly = marksOnly; }

  sign(key: string, x: number, y: number, z: number, w: number, h: number, back = false) {
    const s = back ? 1 : -1;
    this.signs.push({ key, c: [...this.P(x - (s * w) / 2, y - h / 2, z), ...this.P(x + (s * w) / 2, y - h / 2, z), ...this.P(x + (s * w) / 2, y + h / 2, z), ...this.P(x - (s * w) / 2, y + h / 2, z)] });
    return this;
  }
  lens(x: number, y: number, z: number, slot: number) { this.lamps.push({ at: this.P(x, y, z), yaw: Math.atan2(this.m[2], this.m[8]), slot }); return this; }
  get n() { return this.pos.length / 3; }

  use(fin: Fin, hex = 0xffffff) { this.fin = fin; this.rgb = [hex >> 16, (hex >> 8) & 255, hex & 255]; this.ao = 1; this.wear = 0; return this; }
  dim(ao: number) { this.ao = ao; return this; }
  private next() { this.parts++; this.du = hash2(this.parts, 1, 5) * 7; this.dv = hash2(this.parts, 2, 5) * 7; this.seed = hash2(this.parts, 3, 5) * 255; }

  seg(r: number) {
    const s = this.lod === 0 ? 8 + r * 90 : this.lod === 1 ? 5 + r * 30 : 4 + r * 8;
    const cap = [28, 12, 6][this.lod];
    return 2 * Math.round(clamp(s, this.lod ? 4 : 8, cap) / 2);
  }

   
  at(x: number, y: number, z: number, f: () => void, yaw = 0, pitch = 0, roll = 0, scale = 1) {
    let m = ID;
    if (yaw) { const c = Math.cos(yaw), s = Math.sin(yaw); m = mm(m, [c, 0, s, 0, 1, 0, -s, 0, c]); }
    if (pitch) { const c = Math.cos(pitch), s = Math.sin(pitch); m = mm(m, [1, 0, 0, 0, c, -s, 0, s, c]); }
    if (roll) { const c = Math.cos(roll), s = Math.sin(roll); m = mm(m, [c, -s, 0, s, c, 0, 0, 0, 1]); }
    this.within([x, y, z], m, scale, f);
    return this;
  }
  along(from: V3, dir: V3, f: () => void) {
    const y = norm(dir), ref: V3 = Math.abs(y[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const x = norm(cross(y, ref)), z = cross(x, y);
    this.within(from, [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], 1, f);
    return this;
  }
  private within(t: V3, m: M3, s: number, f: () => void) {
    const o = this.o, pm = this.m, k = this.k;
    this.o = this.P(t[0], t[1], t[2]); this.m = mm(pm, m); this.k = k * s;
    f();
    this.o = o; this.m = pm; this.k = k;
  }
  P(x: number, y: number, z: number): V3 {
    const m = this.m, k = this.k;
    return [this.o[0] + (m[0] * x + m[1] * y + m[2] * z) * k, this.o[1] + (m[3] * x + m[4] * y + m[5] * z) * k, this.o[2] + (m[6] * x + m[7] * y + m[8] * z) * k];
  }

  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, wear = this.wear) {
    const m = this.m, k = this.k, i = this.pos.length / 3;
    this.pos.push(this.o[0] + (m[0] * x + m[1] * y + m[2] * z) * k, this.o[1] + (m[3] * x + m[4] * y + m[5] * z) * k, this.o[2] + (m[6] * x + m[7] * y + m[8] * z) * k);
    const a = m[0] * nx + m[1] * ny + m[2] * nz, b = m[3] * nx + m[4] * ny + m[5] * nz, c = m[6] * nx + m[7] * ny + m[8] * nz, l = 127 / (Math.hypot(a, b, c) || 1);
    this.nor.push(Math.round(a * l), Math.round(b * l), Math.round(c * l), 0);
    const fixed = this.fin === F.punched || this.fin === F.led;
    this.uv.push(fixed ? u : u * k + this.du, fixed ? w : w * k + this.dv);
    this.col.push(this.rgb[0], this.rgb[1], this.rgb[2], Math.round(clamp(this.ao, 0, 1) * 255));
    this.aux.push(this.fin, Math.round(wear * 255), 0, this.seed);
    return i;
  }
  tri(a: number, b: number, c: number) {
    const p = this.pos, A = a * 3, B = b * 3, C = c * 3;
    const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-16) return;
    const N = this.nor, s = nx * (N[a * 4] + N[b * 4] + N[c * 4]) + ny * (N[a * 4 + 1] + N[b * 4 + 1] + N[c * 4 + 1]) + nz * (N[a * 4 + 2] + N[b * 4 + 2] + N[c * 4 + 2]);
    if (s >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quad(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  sheet(g: V3[][], facing?: V3, both = false, uvOf?: (i: number, j: number) => P2) { if (this.marksOnly) return this;
    this.next();
    const R = g.length, C = g[0].length, U: number[][] = [], W = [0];
    for (let i = 1; i < R; i++) W.push(W[i - 1] + len(sub(g[i][C >> 1], g[i - 1][C >> 1])));
    for (let i = 0; i < R; i++) { U.push([0]); for (let j = 1; j < C; j++) U[i].push(U[i][j - 1] + len(sub(g[i][j], g[i][j - 1]))); }
    const N = g.map((row, i) => row.map((_, j) => norm(cross(sub(row[Math.min(C - 1, j + 1)], row[Math.max(0, j - 1)]), sub(g[Math.min(R - 1, i + 1)][j], g[Math.max(0, i - 1)][j])))));
    let flip = 1;
    if (facing) { let s = 0; for (const r of N) for (const q of r) s += dot(q, facing); if (s < 0) flip = -1; }
    for (const sg of both ? [flip, -flip] : [flip]) {
      const b = this.n;
      for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) {
        const p = g[i][j], n = N[i][j], t = uvOf ? uvOf(i, j) : [U[i][j], W[i]];
        this.v(p[0], p[1], p[2], n[0] * sg, n[1] * sg, n[2] * sg, t[0], t[1]);
      }
      for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) { const a = b + i * C + j; this.quad(a, a + 1, a + C + 1, a + C); }
    }
    return this;
  }
  poly(p: V3[], n: V3) { if (this.marksOnly) return this;
    const ref: V3 = Math.abs(n[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], t = norm(cross(ref, n)), s = cross(n, t), b = this.n;
    for (const q of p) this.v(q[0], q[1], q[2], n[0], n[1], n[2], dot(q, t), dot(q, s));
    for (let i = 1; i < p.length - 1; i++) this.tri(b, b + i, b + i + 1);
    return this;
  }

   
  box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.008, open = '') { if (this.marksOnly) return this;
    this.next();
    const H = [w / 2, h / 2, d / 2], c = [x, y, z], lo = Math.min(w, h, d);
    r = Math.min(r, lo * 0.4);
    const round = this.hi ? r > 0.0012 && w * h + h * d + w * d > 0.0012 : this.mid && r > 0.012 && lo > 0.08;
    const long = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
    const faces: [number, number, string][] = [[0, 1, 'r'], [0, -1, 'l'], [1, 1, 't'], [1, -1, 'b'], [2, 1, 'k'], [2, -1, 'f']];
    const emit = (q: number[], n: number[], ax: number, wear: number) => {
      const ua = long !== ax ? long : (ax + 1) % 3, va = [0, 1, 2].find((i) => i !== ax && i !== ua)!;
      if (this.fin === F.punched && ax !== long) return this.v(c[0] + q[0], c[1] + q[1], c[2] + q[2], n[0], n[1], n[2], q[va] + 0.0127, 0.5, wear);
      return this.v(c[0] + q[0], c[1] + q[1], c[2] + q[2], n[0], n[1], n[2], q[ua], q[va], wear);
    };
    const corner = new Map<number, number>();
    for (let f = 0; f < 6; f++) {
      const [ax, s, id] = faces[f];
      if (open.includes(id)) continue;
      const ua = (ax + 1) % 3, va = (ax + 2) % 3, ids: number[] = [], n = [0, 0, 0];
      n[ax] = s;
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const sg = [0, 0, 0]; sg[ax] = s; sg[ua] = i; sg[va] = j;
        const q = [0, 1, 2].map((a) => sg[a] * (round && a !== ax ? H[a] - r : H[a]));
        const v = emit(q, n, ax, this.wear);
        ids.push(v); corner.set(f * 8 + (sg[0] > 0 ? 1 : 0) + (sg[1] > 0 ? 2 : 0) + (sg[2] > 0 ? 4 : 0), v);
      }
      this.quad(ids[0], ids[1], ids[2], ids[3]);
    }
    if (!round) return this;
    const fi = (ax: number, s: number) => ax * 2 + (s > 0 ? 0 : 1);
    const has = (ax: number, s: number) => !open.includes(faces[fi(ax, s)][2]);
    const at = (ax: number, sg: number[]) => corner.get(fi(ax, sg[ax]) * 8 + (sg[0] > 0 ? 1 : 0) + (sg[1] > 0 ? 2 : 0) + (sg[2] > 0 ? 4 : 0))!;
    const copy = (ax: number, sg: number[]) => { const n = [0, 0, 0]; n[ax] = sg[ax]; return emit([0, 1, 2].map((a) => sg[a] * (a === ax ? H[a] : H[a] - r)), n, ax, 1); };
    const two = this.hi && r > 0.018;
    const midv = (a: number, b: number, sg: number[]) => {
      const n = [0, 0, 0]; n[a] = sg[a] * 0.7071; n[b] = sg[b] * 0.7071;
      return emit([0, 1, 2].map((i) => (i === a || i === b ? sg[i] * (H[i] - r) + n[i] * r : sg[i] * (H[i] - r))), n, a, 1);
    };
    for (let e = 0; e < 3; e++) {
      const a = (e + 1) % 3, b = (e + 2) % 3;
      for (const i of [-1, 1]) for (const j of [-1, 1]) {
        if (!has(a, i) || !has(b, j)) continue;
        const s0 = [0, 0, 0], s1 = [0, 0, 0]; s0[a] = s1[a] = i; s0[b] = s1[b] = j; s0[e] = -1; s1[e] = 1;
        const A0 = copy(a, s0), A1 = copy(a, s1), B0 = copy(b, s0), B1 = copy(b, s1);
        if (two) { const M0 = midv(a, b, s0), M1 = midv(a, b, s1); this.quad(A0, A1, M1, M0); this.quad(M0, M1, B1, B0); } else this.quad(A0, A1, B1, B0);
      }
    }
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
      if (!has(0, i) || !has(1, j) || !has(2, k)) continue;
      const sg = [i, j, k], A = at(0, sg), B = at(1, sg), C = at(2, sg);
      if (!two) { this.tri(A, B, C); continue; }
      const ab = midv(0, 1, sg), bc = midv(1, 2, sg), ca = midv(2, 0, sg);
      this.tri(A, ab, ca); this.tri(B, bc, ab); this.tri(C, ca, bc); this.tri(ab, bc, ca);
    }
    return this;
  }
  slab(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.008, open = 'b') { return this.box(x, y + h / 2, z, w, h, d, r, open); }
  beam(a: V3, b: V3, w: number, t = w, r = 0.004) { const d = sub(b, a), l = len(d); return this.along(a, d, () => this.box(0, l / 2, 0, w, l, t, r)); }

  lathe(prof: P2[], x = 0, y = 0, z = 0, o: LatheOpts = {}) { if (this.marksOnly) return this;
    this.next();
    let p = prof;
    if (!this.hi) p = simplify(p, this.mid ? 0.008 : 0.03);
    const R = Math.max(...p.map((q) => q[0]));
    const flutes = this.hi && o.flute ? o.flute : undefined;
    let n = !o.seg ? this.seg(R) : this.hi || o.seg <= 4 ? o.seg : Math.max(o.seg <= 8 ? 6 : 4, Math.round((o.seg * (this.mid ? 0.45 : 0.25)) / 2) * 2);
    if (flutes) n = flutes[0] * 4;
    const a0 = o.a0 ?? 0, a1 = o.a1 ?? TAU, sx = o.sx ?? 1, sz = o.sz ?? 1, sgn = o.inner ? -1 : 1, crease = Math.cos(o.crease ?? 0.75);
    const faceted = !!o.seg && o.seg <= 8;
    const N: P2[] = [];
    for (let i = 0; i < p.length - 1; i++) { const dr = p[i + 1][0] - p[i][0], dy = p[i + 1][1] - p[i][1], l = Math.hypot(dr, dy) || 1; N.push([dy / l, -dr / l]); }
    const arc = [0];
    for (let i = 1; i < p.length; i++) arc.push(arc[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const cs: number[] = [], sn: number[] = [], fk: number[] = [], fd: number[] = [];
    for (let k = 0; k <= n; k++) {
      const a = a0 + ((a1 - a0) * k) / n; cs.push(Math.cos(a)); sn.push(Math.sin(a));
      if (flutes) { const ph = (a * flutes[0]) / TAU, t = (ph % 1) * TAU; fk.push(1 - flutes[1] * (0.5 - 0.5 * Math.cos(t))); fd.push((flutes[1] * 0.5 * Math.sin(t) * flutes[0])); } else { fk.push(1); fd.push(0); }
    }
    const grain = this.fin === F.wood || this.fin === F.pole;
    const ring = (i: number, nr: P2) => {
      const b = this.n, [r, h] = p[i];
      for (let k = 0; k <= n; k++) {
        const c = cs[k], s = sn[k], rr = r * fk[k], u = ((a1 - a0) * k * R) / n;
        let nx = c * nr[0] - s * fd[k] * Math.abs(nr[0]), nz = s * nr[0] + c * fd[k] * Math.abs(nr[0]);
        nx /= sx; nz /= sz;
        this.v(x + c * rr * sx, y + h, z + s * rr * sz, nx * sgn, nr[1] * sgn, nz * sgn, grain ? arc[i] : u, grain ? u : arc[i]);
      }
      return b;
    };
    const joinN = (i: number, j: number): P2 => { const a = N[i], b = N[j]; if (!b || a[0] * b[0] + a[1] * b[1] < crease) return a; const l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1; return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
    if (faceted) {
      for (let i = 0; i < N.length; i++) for (let k = 0; k < n; k++) {
        const a = a0 + ((a1 - a0) * (k + 0.5)) / n, nx = Math.cos(a) * N[i][0] * sgn, ny = N[i][1] * sgn, nz = Math.sin(a) * N[i][0] * sgn;
        const q = (kk: number, ii: number) => this.v(x + cs[kk] * p[ii][0] * sx, y + p[ii][1], z + sn[kk] * p[ii][0] * sz, nx, ny, nz, kk * R * 0.7 + (kk - k) * 0.01, arc[ii]);
        this.quad(q(k, i), q(k + 1, i), q(k + 1, i + 1), q(k, i + 1));
      }
      return this;
    }
    let prev = -1, prevN: P2 | null = null;
    for (let i = 0; i < N.length; i++) {
      const s0 = joinN(i, i - 1), s1 = joinN(i, i + 1);
      const A = prevN && Math.abs(prevN[0] - s0[0]) < 1e-6 && Math.abs(prevN[1] - s0[1]) < 1e-6 ? prev : ring(i, s0);
      const B = ring(i + 1, s1);
      for (let k = 0; k < n; k++) this.quad(A + k, A + k + 1, B + k + 1, B + k);
      prev = B; prevN = s1;
    }
    return this;
  }
  cyl(x: number, y: number, z: number, r: number, h: number, r1 = r, o: LatheOpts & { b?: number; cap?: boolean; bottom?: boolean } = {}) {
    const b = this.hi ? Math.min(o.b ?? 0.006, h * 0.3, r * 0.3, r1 * 0.3) : 0, p: P2[] = [];
    if (o.bottom) { p.push([0, 0]); if (b > 0.001) p.push([r - b, 0], [r, b]); else p.push([r, 0]); } else p.push([r, 0]);
    if (o.cap === false) p.push([r1, h]);
    else { if (b > 0.001) p.push([r1, h - b], [r1 - b, h]); else p.push([r1, h]); p.push([0, h]); }
    return this.lathe(p, x, y, z, o);
  }
  rod(a: V3, b: V3, r: number, r1 = r, caps = 0, seg?: number) {
    const d = sub(b, a), l = len(d);
    if (l < 1e-5) return this;
    return this.along(a, d, () => this.cyl(0, 0, 0, r, l, r1, { cap: caps > 0, bottom: caps > 1, seg, b: Math.min(0.004, r * 0.2) }));
  }
  pipe(path: V3[], r: number | ((t: number) => number), o: { seg?: number; caps?: boolean; sect?: P2[]; up?: V3 } = {}) { if (this.marksOnly) return this;
    if (!this.hi && path.length > 14) { const k = this.mid ? 2 : 3, q = path.filter((_, i) => i % k === 0); if (q[q.length - 1] !== path[path.length - 1]) q.push(path[path.length - 1]); path = q; }
    this.next();
    const R = (t: number) => (typeof r === 'number' ? r : r(t)), n = path.length;
    const seg = o.seg ? (this.hi ? o.seg : Math.max(4, o.seg >> this.lod)) : Math.min(this.seg(R(0)), [16, 8, 4][this.lod]);
    const sect: P2[] = o.sect ?? ngon(seg, 1), S = sect.length;
    const T = path.map((_, i) => norm(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)])));
    let u: V3 = o.up ?? (Math.abs(T[0][1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]);
    u = norm(sub(u, mul(T[0], dot(u, T[0]))));
    const grain = this.fin === F.wood || this.fin === F.pole, r0 = R(0);
    let arc = 0;
    const base = this.n, frames: [V3, V3][] = [];
    for (let i = 0; i < n; i++) {
      if (i) arc += len(sub(path[i], path[i - 1]));
      u = norm(sub(u, mul(T[i], dot(u, T[i]))));
      const w = cross(T[i], u), rr = R(i / (n - 1)); frames.push([u, w]);
      for (let k = 0; k <= S; k++) {
        const [a, b] = sect[k % S], l = Math.hypot(a, b) || 1, d = add(mul(u, a), mul(w, b)), q = add(path[i], mul(d, rr)), along = (k / S) * TAU * r0;
        this.v(q[0], q[1], q[2], d[0] / l, d[1] / l, d[2] / l, grain ? arc : along, grain ? along : arc);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < S; k++) { const a = base + i * (S + 1) + k; this.quad(a, a + 1, a + S + 2, a + S + 1); }
    if (o.caps) for (const i of [0, n - 1]) {
      const [a, b] = frames[i], rr = R(i ? 1 : 0);
      this.poly(sect.map(([s, t]) => add(path[i], mul(add(mul(a, s), mul(b, t)), rr))), i ? T[i] : mul(T[i], -1));
    }
    return this;
  }
  strap(path: V3[], w: number, t: number, side: V3 = [1, 0, 0]) { if (this.marksOnly) return this;
    if (!this.hi && path.length > 6) { const k = this.mid ? 2 : 3, q = path.filter((_, i) => i % k === 0); if (q[q.length - 1] !== path[path.length - 1]) q.push(path[path.length - 1]); path = q; }
    this.next();
    const n = path.length, N = path.map((_, i) => norm(cross(sub(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]), side)));
    const arc = [0]; for (let i = 1; i < n; i++) arc.push(arc[i - 1] + len(sub(path[i], path[i - 1])));
    for (const [fa, fb] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const b = this.n;
      for (let i = 0; i < n; i++) {
        const nn = fa ? mul(N[i], fa) : mul(side, fb), across = fa ? mul(side, w / 2) : mul(N[i], t / 2), c = add(path[i], fa ? mul(N[i], (fa * t) / 2) : mul(side, (fb * w) / 2));
        for (const s of [-1, 1]) { const q = add(c, mul(across, s)); this.v(q[0], q[1], q[2], nn[0], nn[1], nn[2], arc[i], s * (fa ? w : t) / 2); }
      }
      for (let i = 0; i < n - 1; i++) this.quad(b + i * 2, b + i * 2 + 1, b + i * 2 + 3, b + i * 2 + 2);
    }
    for (const i of [0, n - 1]) {
      const t3 = norm(sub(path[i], path[i ? i - 1 : 1])), a = mul(side, w / 2), c = mul(N[i], t / 2), p = path[i];
      this.poly([add(add(p, a), c), add(sub(p, a), c), sub(sub(p, a), c), sub(add(p, a), c)], t3);
    }
    return this;
  }

  prism(outline: P2[], z0: number, z1: number, r = 0.006, o: { front?: boolean; back?: boolean } = {}) { if (this.marksOnly) return this;
    this.next();
    let p = outline;
    let A = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; A += a[0] * b[1] - b[0] * a[1]; }
    if (A < 0) p = [...p].reverse();
    const n = p.length;
    r = this.hi ? Math.min(r, (z1 - z0) * 0.4) : 0;
    const E: P2[] = p.map((a, i) => { const b = p[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; return [dy / l, -dx / l]; });
    const V: P2[] = p.map((_, i) => {
      const a = E[(i + n - 1) % n], b = E[i], k = 1 / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
      return [(a[0] + b[0]) * k, (a[1] + b[1]) * k];
    });
    const inset = (d: number): P2[] => p.map((q, i) => [q[0] - V[i][0] * d, q[1] - V[i][1] * d]);
    const inner = r > 0 ? inset(r) : p;
    const sm = (i: number, e: number): P2 => { const a = E[(i + n - 1) % n], b = E[i]; if (a[0] * b[0] + a[1] * b[1] < 0.7) return E[e]; const l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
    let arc = 0;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, l = Math.hypot(p[j][0] - p[i][0], p[j][1] - p[i][1]), A0 = sm(i, i), B0 = sm(j, i), u0 = arc, u1 = (arc += l);
      const s = (q: P2, nn: P2, z: number, u: number, nz = 0, wear = this.wear) => this.v(q[0], q[1], z, nn[0], nn[1], nz, u, z, wear);
      this.quad(s(p[i], A0, z0 + r, u0), s(p[j], B0, z0 + r, u1), s(p[j], B0, z1 - r, u1), s(p[i], A0, z1 - r, u0));
      if (r > 0) for (const [zo, zi, sg, on] of [[z0 + r, z0, -1, o.front ?? true], [z1 - r, z1, 1, o.back ?? true]] as const) {
        if (!on) continue;
        this.quad(s(p[i], A0, zo, u0, 0, 1), s(p[j], B0, zo, u1, 0, 1), s(inner[j], [0, 0], zi, u1, sg, 1), s(inner[i], [0, 0], zi, u0, sg, 1));
      }
    }
    const T = earcut(inner);
    for (const [z, sg, on] of [[z0, -1, o.front ?? true], [z1, 1, o.back ?? true]] as const) {
      if (!on) continue;
      const b = this.n;
      for (const q of inner) this.v(q[0], q[1], z, 0, 0, sg, q[0], q[1]);
      for (let i = 0; i < T.length; i += 3) this.tri(b + T[i], b + T[i + 1], b + T[i + 2]);
    }
    return this;
  }
  side(outline: P2[], x0: number, x1: number, r = 0.006) { return this.at(0, 0, 0, () => this.prism(outline.map(([z, y]) => [-z, y] as P2), x0, x1, r), Math.PI / 2); }
  plan(outline: P2[], y0: number, y1: number, r = 0.006, bottom = true) { return this.at(0, 0, 0, () => this.prism(outline.map(([x, z]) => [x, -z] as P2), y0, y1, r, { front: bottom }), 0, -Math.PI / 2); }

  loft(rings: V3[][], o: { caps?: boolean } = {}) { if (this.marksOnly) return this;
    this.next();
    const S = rings[0].length, R = rings.length;
    const cen = (g: V3[]) => mul(g.reduce((a, b) => add(a, b), [0, 0, 0] as V3), 1 / g.length);
    const base = this.n; let arc = 0;
    let side = 0;
    for (let i = 0; i < R - 1; i++) {
      const g = rings[i], h = rings[i + 1], c = mix3(cen(g), cen(h), 0.5);
      for (let k = 0; k < S; k++) { const a = g[k], b = g[(k + 1) % S], d = h[k]; side += dot(cross(sub(b, a), sub(d, a)), sub(a, c)); }
    }
    for (let i = 0; i < R; i++) {
      const g = rings[i], c = cen(g); if (i) arc += len(sub(g[0], rings[i - 1][0]));
      let per = 0;
      for (let k = 0; k <= S; k++) {
        const q = g[k % S], t = sub(g[(k + 1) % S], g[(k + S - 1) % S]), l = sub(rings[Math.min(R - 1, i + 1)][k % S], rings[Math.max(0, i - 1)][k % S]);
        let nn = norm(cross(t, l)); if (side < 0) nn = mul(nn, -1);
        if (k) per += len(sub(q, g[k - 1]));
        this.v(q[0], q[1], q[2], nn[0], nn[1], nn[2], per, arc);
      }
    }
    for (let i = 0; i < R - 1; i++) for (let k = 0; k < S; k++) { const a = base + i * (S + 1) + k; this.quad(a, a + 1, a + S + 2, a + S + 1); }
    if (o.caps !== false) {
      this.poly(rings[0], norm(sub(cen(rings[0]), cen(rings[1]))));
      this.poly(rings[R - 1], norm(sub(cen(rings[R - 1]), cen(rings[R - 2]))));
    }
    return this;
  }
  ball(x: number, y: number, z: number, r: number, sy = 1, o: LatheOpts = {}) { if (this.marksOnly) return this;
    const k = this.hi ? 10 : this.mid ? 6 : 4;
    return this.lathe(Array.from({ length: k + 1 }, (_, i) => { const a = (i / k - 0.5) * Math.PI; return [Math.max(0, Math.cos(a) * r), Math.sin(a) * r * sy] as P2; }), x, y, z, o);
  }
  bolt(at: V3, dir: V3, r = 0.012) {
    if (!this.hi) return this;
    return this.along(at, dir, () => { this.lathe([[r * 1.4, 0], [r * 1.4, r * 0.2], [r, r * 0.2]], 0, 0, 0, { seg: 12 }); this.lathe([[r, r * 0.2], [r, r * 0.9], [r * 0.8, r * 1.05], [0, r * 1.05]], 0, 0, 0, { seg: 6 }); });
  }
  stud(at: V3, dir: V3, r = 0.008) { if (this.hi) this.along(at, dir, () => this.lathe([[r, 0], [r * 0.6, r * 0.45], [0, r * 0.55]], 0, 0, 0, { seg: 10, crease: 1.6 })); return this; }

  data(ground = 0, bake = this.hi): Part {
    const n = this.n, pos = new Float32Array(this.pos), nor = new Int8Array(this.nor), col = new Uint8Array(this.col), aux = new Uint8Array(this.aux), idx = new Uint32Array(this.idx);
    if (bake && n) occlude(pos, nor, col, idx, ground);
    for (let i = 0; i < n; i++) {
      const h = Math.max(0, pos[i * 3 + 1] - ground);
      aux[i * 4 + 2] = Math.min(255, Math.round(h * 127));
      if (!bake) {
        const k = (0.62 + 0.38 * clamp(h / 0.5, 0, 1)) * (nor[i * 4 + 1] < -60 ? 0.8 : 1);
        col[i * 4 + 3] = col[i * 4 + 3] * k;
      }
    }
    return { pos, nor, uv: new Float32Array(this.uv), col, aux, idx };
  }
}

export function rise(r0: number, y0: number, r1: number, y1: number): P2[] {
  const out: P2[] = [[r0, y0]];
  for (const h of [0.12, 0.3, 0.6, 1.0, 1.5, 2.1]) if (h > y0 + 0.05 && h < y1 - 0.1) out.push([lerp(r0, r1, (h - y0) / (y1 - y0)), h]);
  out.push([r1, y1]);
  return out;
}

function simplify(p: P2[], tol: number): P2[] {
  if (p.length < 4) return p;
  const keep = new Uint8Array(p.length); keep[0] = keep[p.length - 1] = 1;
  const go = (a: number, b: number) => {
    let best = 0, at = -1;
    const dx = p[b][0] - p[a][0], dy = p[b][1] - p[a][1], l2 = dx * dx + dy * dy || 1e-12;
    for (let i = a + 1; i < b; i++) {
      const t = clamp(((p[i][0] - p[a][0]) * dx + (p[i][1] - p[a][1]) * dy) / l2, 0, 1), d = Math.hypot(p[i][0] - p[a][0] - dx * t, p[i][1] - p[a][1] - dy * t);
      if (d > best) { best = d; at = i; }
    }
    if (best > tol) { keep[at] = 1; go(a, at); go(at, b); }
  };
  go(0, p.length - 1);
  return p.filter((_, i) => keep[i]);
}

function earcut(p: P2[]): number[] {
  const idx = p.map((_, i) => i), out: number[] = [];
  const cr = (a: P2, b: P2, c: P2) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  if (idx.every((i) => cr(p[i], p[(i + 1) % p.length], p[(i + 2) % p.length]) >= -1e-12)) { for (let i = 1; i < p.length - 1; i++) out.push(0, i, i + 1); return out; }
  let guard = p.length * p.length;
  while (idx.length > 3 && guard-- > 0) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cr(p[a], p[b], p[c]) <= 1e-12) continue;
      if (idx.some((q) => q !== a && q !== b && q !== c && cr(p[a], p[b], p[q]) > 0 && cr(p[b], p[c], p[q]) > 0 && cr(p[c], p[a], p[q]) > 0)) continue;
      out.push(a, b, c); idx.splice(i, 1); cut = true; break;
    }
    if (!cut) break;
  }
  for (let i = 1; i < idx.length - 1; i++) out.push(idx[0], idx[i], idx[i + 1]);
  return out;
}

const ND = 10, DIRS: V3[] = Array.from({ length: ND }, (_, i) => { const z = 0.25 + (0.72 * i) / (ND - 1), r = Math.sqrt(1 - z * z), a = i * 2.4; return [Math.cos(a) * r, Math.sin(a) * r, z]; });
const STEPS = [1.2, 2.4, 4, 6.5, 10, 15];

function occlude(pos: Float32Array, nor: Int8Array, col: Uint8Array, idx: Uint32Array, ground: number) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const ex = x1 - x0, ey = y1 - y0, ez = z1 - z0;
  let cell = clamp(Math.cbrt(Math.max(ex, 0.2) * Math.max(ey, 0.2) * Math.max(ez, 0.2)) / 60, 0.014, 0.06);
  cell = Math.max(cell, Math.max(ex, ey, ez) / 500);
  const inv = 1 / cell, X = Math.ceil(ex * inv) + 3, Y = Math.ceil(ey * inv) + 3, Z = Math.ceil(ez * inv) + 3, g = new Uint8Array(X * Y * Z);
  const ox = x0 - cell, oy = y0 - cell, oz = z0 - cell;
  for (let t = 0; t < idx.length; t += 3) {
    let a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const L = (p: number, q: number) => Math.abs(pos[p] - pos[q]) + Math.abs(pos[p + 1] - pos[q + 1]) + Math.abs(pos[p + 2] - pos[q + 2]);
    const ab = L(a, b), bc = L(b, c), ca = L(c, a);
    if (ca <= ab && ca <= bc) { const q = a; a = b; b = c; c = q; } else if (ab <= bc && ab <= ca) { const q = c; c = a; a = b; b = q; }
    const long = Math.ceil(Math.max(ab, bc, ca) * inv * 1.1), wide = Math.ceil(Math.min(ab, bc, ca) * inv * 1.1);
    for (let i = 0; i <= long; i++) {
      const u = long ? i / long : 0;
      const px = pos[a] + (pos[b] - pos[a]) * u, py = pos[a + 1] + (pos[b + 1] - pos[a + 1]) * u, pz = pos[a + 2] + (pos[b + 2] - pos[a + 2]) * u;
      const qx = pos[a] + (pos[c] - pos[a]) * u - px, qy = pos[a + 1] + (pos[c + 1] - pos[a + 1]) * u - py, qz = pos[a + 2] + (pos[c + 2] - pos[a + 2]) * u - pz;
      const m = Math.ceil(wide * u);
      for (let j = 0; j <= m; j++) { const v = m ? j / m : 0; g[(Math.floor((py + qy * v - oy) * inv) * Z + Math.floor((pz + qz * v - oz) * inv)) * X + Math.floor((px + qx * v - ox) * inv)] = 1; }
    }
  }
  const reach = clamp(Math.max(ex, ey, ez) * 0.3, 0.25, 0.7), steps = STEPS.map((s) => s * cell).filter((s, i) => i < 3 || s < reach), fall = steps.map((s) => 1.1 - (0.6 * s) / Math.max(reach, s));
  const seen = new Map<number, number>();
  for (let i = 0; i < pos.length / 3; i++) {
    let nx = nor[i * 4] / 127, ny = nor[i * 4 + 1] / 127, nz = nor[i * 4 + 2] / 127;
    const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
    const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz);
    const key = ((Math.floor((y - oy) * inv) * Z + Math.floor((z - oz) * inv)) * X + Math.floor((x - ox) * inv)) * 6 + (ax > ay && ax > az ? (nx > 0 ? 0 : 1) : ay > az ? (ny > 0 ? 2 : 3) : nz > 0 ? 4 : 5);
    let o = seen.get(key);
    if (o === undefined) {
      let tx = ay < 0.9 ? -nz : 0, ty = ay < 0.9 ? 0 : nz, tz = ay < 0.9 ? nx : -ny;
      const tl = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      const bx = ny * tz - nz * ty, by = nz * tx - nx * tz, bz = nx * ty - ny * tx;
      const sx = (x - ox) + nx * cell * 1.6, sy = (y - oy) + ny * cell * 1.6, sz = (z - oz) + nz * cell * 1.6;
      o = 0;
      for (let d = 0; d < ND; d++) {
        const e = DIRS[d];
        const dx = tx * e[0] + bx * e[1] + nx * e[2], dy = ty * e[0] + by * e[1] + ny * e[2], dz = tz * e[0] + bz * e[1] + nz * e[2];
        let hit = 0;
        for (let s = 0; s < steps.length; s++) {
          const r = steps[s], I = Math.floor((sx + dx * r) * inv), J = Math.floor((sy + dy * r) * inv), K = Math.floor((sz + dz * r) * inv);
          if (I < 0 || J < 0 || K < 0 || I >= X || J >= Y || K >= Z) break;
          if (g[(J * Z + K) * X + I]) { hit = fall[s]; break; }
        }
        if (dy < -0.05) hit = Math.max(hit, 0.7 * clamp(1 - Math.max(0, (ground - y) / dy) / 0.8, 0, 1));
        o += hit;
      }
      o = clamp(1 - (o / ND) * 0.95, 0.4, 1);
      seen.set(key, o);
    }
    col[i * 4 + 3] = col[i * 4 + 3] * o;
  }
}

export function merge(list: { p: Part; at?: V3; yaw?: number; sx?: number }[]): Part {
  if (list.length === 1 && !list[0].at && !list[0].yaw && !list[0].sx) return list[0].p;
  let nv = 0, ni = 0;
  for (const { p } of list) { nv += p.pos.length / 3; ni += p.idx.length; }
  const o: Part = { pos: new Float32Array(nv * 3), nor: new Int8Array(nv * 4), uv: new Float32Array(nv * 2), col: new Uint8Array(nv * 4), aux: new Uint8Array(nv * 4), idx: new Uint32Array(ni) };
  let v = 0, k = 0;
  for (const { p, at = [0, 0, 0], yaw = 0, sx = 1 } of list) {
    const c = Math.cos(yaw), s = Math.sin(yaw), n = p.pos.length / 3;
    for (let i = 0; i < n; i++) {
      const x = p.pos[i * 3] * sx, z = p.pos[i * 3 + 2], a = (v + i) * 3, b = (v + i) * 4;
      o.pos[a] = at[0] + x * c + z * s; o.pos[a + 1] = at[1] + p.pos[i * 3 + 1]; o.pos[a + 2] = at[2] - x * s + z * c;
      o.nor[b] = Math.round(p.nor[i * 4] * c + p.nor[i * 4 + 2] * s); o.nor[b + 1] = p.nor[i * 4 + 1]; o.nor[b + 2] = Math.round(p.nor[i * 4 + 2] * c - p.nor[i * 4] * s);
    }
    o.uv.set(p.uv, v * 2); o.col.set(p.col, v * 4); o.aux.set(p.aux, v * 4);
    for (let i = 0; i < p.idx.length; i++) o.idx[k + i] = p.idx[i] + v;
    v += n; k += p.idx.length;
  }
  return o;
}
export function aloft(p: Part) { for (let i = 2; i < p.aux.length; i += 4) p.aux[i] = 255; return p; }
