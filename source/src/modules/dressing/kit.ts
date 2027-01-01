import * as THREE from 'three/webgpu';

export type V3 = [x: number, y: number, z: number];
export type P2 = [a: number, b: number];

export interface Surf { key: string; c: V3; rough: number; metal: number; glow: number }

const toLin = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const hex = (h: number): V3 => [toLin(((h >> 16) & 255) / 255), toLin(((h >> 8) & 255) / 255), toLin((h & 255) / 255)];
const NATURAL: V3 = [-1, 1, 1];

export const lib = (key: string, color?: number): Surf => ({ key, c: color === undefined ? NATURAL : hex(color), rough: 1, metal: 0, glow: 0 });
export const solid = (color: number, o: { rough?: number; metal?: number; glow?: number } = {}): Surf =>
  ({ key: '@solid', c: hex(color), rough: o.rough ?? 0.6, metal: o.metal ?? 0, glow: o.glow ?? 0 });
export const leaf = (color: number, glow = 0): Surf => ({ key: '@leaf', c: hex(color), rough: 0.75, metal: 0, glow });
export const glass = (color = 0x8fa6ad): Surf => ({ key: '@glass', c: hex(color), rough: 0.05, metal: 0.5, glow: 0 });
export const paintOn = (color: number): Surf => ({ key: '@decal', c: hex(color), rough: 0.7, metal: 0, glow: 0 });
export const shade = (s: Surf, f: number): Surf => ({ ...s, c: s.c[0] < 0 ? [-1, s.c[1] * f, 1] : [s.c[0] * f, s.c[1] * f, s.c[2] * f] });

export const SPRAYS = ['leaf', 'fine', 'bloom', 'grass'] as const;
export type Spray = typeof SPRAYS[number];

export class Buf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; srf: number[] = []; idx: number[] = [];
  both = false;
}

export interface Label { text: string; fg: number; bg?: number; font?: 'sans' | 'bold' | 'serif' | 'condensed' | 'italic'; glow?: number }
export interface LabelQuad { spec: Label; aspect: number; p: V3[] }
export interface Picture { id: string; w: number; h: number; paint(g: CanvasRenderingContext2D, w: number, h: number): void; glow?: number; cutout?: boolean; rough?: number }
export type Crop = [number, number, number, number];
export interface PictureQuad { spec: Picture; p: V3[]; crop?: Crop }
export interface ModelSpot { id: string; m: number[]; scale: number; shadow?: boolean }

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3, f = 1): V3 => [a[0] + b[0] * f, a[1] + b[1] * f, a[2] + b[2] * f];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V3): V3 => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const anyPerp = (d: V3): V3 => norm(cross(d, Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));

export function seeded(seed: string | number) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Kit {
  readonly bufs = new Map<string, Buf>();
  readonly labels: LabelQuad[] = [];
  readonly pictures: PictureQuad[] = [];
  readonly models: ModelSpot[] = [];
  readonly lod: number;
  rng: () => number = seeded(1);
  vary: () => number = seeded(2);
  grime = 0.35;
  hasModel: (id: string) => boolean = () => false;
  private m = new THREE.Matrix4();
  private n = new THREE.Matrix3();
  private flip = false;
  private floor = 0;
  private off: P2 = [0, 0];

  constructor(lod: number) { this.lod = lod; }
  get near() { return this.lod === 0; }
  pick<T>(near: T, far: T): T { return this.lod === 0 ? near : far; }
  detail(fn: () => void) { if (this.lod === 0) fn(); }

  begin(x: number, y: number, z: number, yaw: number, seed: string) {
    this.m.makeRotationY(yaw).setPosition(x, y, z);
    this.n.getNormalMatrix(this.m); this.flip = false; this.floor = y; this.grime = 0.35;
    this.rng = seeded(seed); this.vary = seeded(`${seed}~`);
    const o = seeded(`${seed}@`); this.off = [o() * 8, o() * 8];
  }

  with(t: THREE.Matrix4, fn: () => void) {
    const m = this.m, n = this.n, f = this.flip;
    this.m = m.clone().multiply(t); this.n = new THREE.Matrix3().getNormalMatrix(this.m); this.flip = this.m.determinant() < 0;
    try { fn(); } finally { this.m = m; this.n = n; this.flip = f; }
  }
  at(x: number, y: number, z: number, yaw: number, fn: () => void) { this.with(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), fn); }
  rot(x: number, y: number, z: number, pitch: number, yaw: number, roll: number, fn: () => void) {
    this.with(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, roll, 'YXZ')).setPosition(x, y, z), fn);
  }
  scaled(x: number, y: number, z: number, s: number | V3, fn: () => void) {
    const [a, b, c] = typeof s === 'number' ? [s, s, s] : s;
    this.with(new THREE.Matrix4().makeScale(a, b, c).setPosition(x, y, z), fn);
  }
  world(p: V3): V3 {
    const e = this.m.elements;
    return [e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13], e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]];
  }

  sink(key: string) {
    let b = this.bufs.get(key);
    if (!b) this.bufs.set(key, (b = new Buf()));
    return { b, m: this.m.elements, n: this.n.elements };
  }

  private buf(s: Surf) { let b = this.bufs.get(s.key); if (!b) { this.bufs.set(s.key, (b = new Buf())); b.both = s.key === '@leaf' || s.key === '@spray'; } return b; }
  private vert(b: Buf, s: Surf, p: V3, n: V3, u: number, v: number, ao = 1) {
    const e = this.m.elements, q = this.n.elements;
    const y = e[1] * p[0] + e[5] * p[1] + e[9] * p[2] + e[13];
    b.pos.push(e[0] * p[0] + e[4] * p[1] + e[8] * p[2] + e[12], y, e[2] * p[0] + e[6] * p[1] + e[10] * p[2] + e[14]);
    let nx = q[0] * n[0] + q[3] * n[1] + q[6] * n[2], ny = q[1] * n[0] + q[4] * n[1] + q[7] * n[2], nz = q[2] * n[0] + q[5] * n[1] + q[8] * n[2];
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    b.nor.push(nx, ny, nz);
    b.uv.push(u + this.off[0], v + this.off[1]);
    let k = ao;
    if (s.glow <= 0 && s.key !== '@decal' && s.key !== '@glass') {
      const h = Math.min(1, Math.max(0, (y - this.floor) / 0.6));
      k *= 1 - this.grime * (1 - h) * (Math.abs(ny) > 0.8 && h > 0.05 ? 0.5 : 1);
      if (ny < -0.5) k *= 0.7;
    }
    if (s.c[0] < 0) b.col.push(-1, s.c[1] * k, 0); else b.col.push(s.c[0] * k, s.c[1] * k, s.c[2] * k);
    b.srf.push(s.rough, s.metal, s.glow);
    return b.pos.length / 3 - 1;
  }
  private tri(b: Buf, i: number, j: number, k: number) {
    if (this.flip) b.idx.push(i, k, j); else b.idx.push(i, j, k);
    if (b.both) b.idx.push(i, k, j);
  }

  face(s: Surf, pts: V3[], o: { toward?: V3; soft?: V3[]; ao?: number[] } = {}) {
    let n: V3 = [0, 0, 0];
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length];
      n = [n[0] + (a[1] - c[1]) * (a[2] + c[2]), n[1] + (a[2] - c[2]) * (a[0] + c[0]), n[2] + (a[0] - c[0]) * (a[1] + c[1])];
    }
    if (len(n) < 1e-10) return;
    n = norm(n);
    const rev = !!o.toward && dot(n, o.toward) < 0;
    if (rev) n = [-n[0], -n[1], -n[2]];
    const t: V3 = Math.abs(n[1]) > 0.95 ? [1, 0, 0] : norm(cross([0, 1, 0], n)), w = cross(n, t), b = this.buf(s), i0 = b.pos.length / 3;
    pts.forEach((p, i) => this.vert(b, s, p, o.soft?.[i] ?? n, dot(p, t), dot(p, w), o.ao?.[i]));
    for (let i = 1; i + 1 < pts.length; i++) if (rev) this.tri(b, i0, i0 + i + 1, i0 + i); else this.tri(b, i0, i0 + i, i0 + i + 1);
  }

  grid(s: Surf, g: V3[][], o: { normals?: V3[][]; ao?: number[][]; flip?: boolean } = {}) {
    const R = g.length, C = g[0]?.length ?? 0;
    if (R < 2 || C < 2) return;
    const b = this.buf(s), i0 = b.pos.length / 3;
    const us = [0], vs = [0], mc = C >> 1, mr = R >> 1;
    for (let c = 1; c < C; c++) us.push(us[c - 1] + len(sub(g[mr][c], g[mr][c - 1])));
    for (let r = 1; r < R; r++) vs.push(vs[r - 1] + len(sub(g[r][mc], g[r - 1][mc])));
    for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
      let n = o.normals?.[r][c];
      if (!n) {
        n = norm(cross(sub(g[r][Math.min(C - 1, c + 1)], g[r][Math.max(0, c - 1)]), sub(g[Math.min(R - 1, r + 1)][c], g[Math.max(0, r - 1)][c])));
        if (o.flip) n = [-n[0], -n[1], -n[2]];
      }
      this.vert(b, s, g[r][c], n, us[c], vs[r], o.ao?.[r][c]);
    }
    for (let r = 0; r + 1 < R; r++) for (let c = 0; c + 1 < C; c++) {
      const a = i0 + r * C + c, d = a + C;
      if (o.flip) { this.tri(b, a, d + 1, a + 1); this.tri(b, a, d, d + 1); } else { this.tri(b, a, a + 1, d + 1); this.tri(b, a, d + 1, d); }
    }
  }

   
  box(s: Surf, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, bevel?: number, skip = '') {
    const lo: V3 = [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], hi: V3 = [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)];
    const size = sub(hi, lo), least = Math.min(...size);
    if (!skip && lo[1] <= 0.01) skip = 'b';
    const r = this.near ? Math.min(bevel ?? Math.min(0.025, least * 0.18), least * 0.4) : 0;
    const SK = ['lr', 'bt', 'fk'];
    const open = (a: number, d: number) => skip.includes(SK[a][d > 0 ? 1 : 0]);
    const dir = (a: number, d: number): V3 => { const v: V3 = [0, 0, 0]; v[a] = d; return v; };
    const val = (a: number, d: number, inset: boolean) => (d > 0 ? hi[a] - (inset && !open(a, d) ? r : 0) : lo[a] + (inset && !open(a, d) ? r : 0));
    const P = (spec: [number, number, boolean][]): V3 => { const p: V3 = [0, 0, 0]; for (const [a, d, i] of spec) p[a] = val(a, d, i); return p; };
    const chamfer = r > 0.0015;
    for (let a = 0; a < 3; a++) for (const d of [-1, 1]) {
      if (open(a, d)) continue;
      const u = (a + 1) % 3, v = (a + 2) % 3, f = (i: number, j: number, y?: number): V3 => { const p = P([[a, d, false], [u, i, chamfer], [v, j, chamfer]]); if (y !== undefined) p[1] = y; return p; };
      if (a !== 1 && chamfer && this.grime > 0 && hi[1] - lo[1] > 1.4 && lo[1] < 0.3 && lo[1] > -0.5) {
        const iu = u === 1;
        const q = (i: number, y: number | null, j: number) => (iu ? f(j, i, y ?? undefined) : f(i, j, y ?? undefined));
        this.face(s, [q(-1, null, -1), q(1, null, -1), q(1, 0.6, 0), q(-1, 0.6, 0)], { toward: dir(a, d) });
        this.face(s, [q(-1, 0.6, 0), q(1, 0.6, 0), q(1, null, 1), q(-1, null, 1)], { toward: dir(a, d) });
      } else this.face(s, [f(-1, -1), f(1, -1), f(1, 1), f(-1, 1)], { toward: dir(a, d) });
    }
    if (!chamfer) return;
    for (let a = 0; a < 3; a++) for (const i of [-1, 1]) for (const j of [-1, 1]) {
      const u = (a + 1) % 3, v = (a + 2) % 3;
      if (open(u, i) || open(v, j)) continue;
      const A = (d: number) => P([[a, d, true], [u, i, false], [v, j, true]]), B = (d: number) => P([[a, d, true], [u, i, true], [v, j, false]]);
      const t = add(dir(u, i), dir(v, j)), na = norm(add(dir(u, i), t, 0.25)), nb = norm(add(dir(v, j), t, 0.25));
      this.face(s, [A(-1), A(1), B(1), B(-1)], { toward: t, soft: [na, na, nb, nb] });
    }
    for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
      if (open(0, i) || open(1, j) || open(2, k)) continue;
      this.face(s, [P([[0, i, false], [1, j, true], [2, k, true]]), P([[0, i, true], [1, j, false], [2, k, true]]), P([[0, i, true], [1, j, true], [2, k, false]])], { toward: [i, j, k] });
    }
  }
  cbox(s: Surf, x: number, y: number, z: number, w: number, h: number, d: number, bevel?: number, skip = '') {
    this.box(s, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, bevel, skip);
  }
  beam(s: Surf, a: V3, b: V3, w: number, h = w, bevel?: number) {
    const d = sub(b, a), L = len(d);
    if (L < 1e-5) return;
    const Z = norm(d), X = Math.abs(Z[1]) > 0.99 ? ([1, 0, 0] as V3) : norm(cross([0, 1, 0], Z)), Y = cross(Z, X);
    const t = new THREE.Matrix4().makeBasis(new THREE.Vector3(...X), new THREE.Vector3(...Y), new THREE.Vector3(...Z)).setPosition(...a);
    this.with(t, () => this.box(s, -w / 2, -h / 2, 0, w / 2, h / 2, L, bevel, ' '));
  }

  private segs(seg?: number) { return this.near ? seg ?? 16 : Math.max(4, Math.min(8, Math.round((seg ?? 16) / 3))); }

  lathe(s: Surf, x: number, y: number, z: number, prof: P2[], seg?: number) {
    const N = this.segs(seg), b = this.buf(s);
    const ns = prof.slice(1).map((p, i): P2 => { const dr = p[0] - prof[i][0], dy = p[1] - prof[i][1], l = Math.hypot(dr, dy) || 1; return [dy / l, -dr / l]; });
    const smooth = (i: number, j: number): P2 => {
      const a = ns[i], c = ns[j];
      if (!c || a[0] * c[0] + a[1] * c[1] < 0.75) return a;
      const l = Math.hypot(a[0] + c[0], a[1] + c[1]) || 1; return [(a[0] + c[0]) / l, (a[1] + c[1]) / l];
    };
    const R = Math.max(...prof.map((p) => p[0]));
    let v = 0;
    for (let i = 0; i < ns.length; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], L = Math.hypot(r1 - r0, y1 - y0);
      if (L < 1e-6) continue;
      const n0 = smooth(i, i - 1), n1 = smooth(i, i + 1), flatCap = Math.abs(ns[i][1]) > 0.9, i0 = b.pos.length / 3;
      for (let k = 0; k <= N; k++) {
        const a = (k / N) * Math.PI * 2, c = Math.cos(a), d = Math.sin(a);
        this.vert(b, s, [x + c * r0, y + y0, z + d * r0], [c * n0[0], n0[1], d * n0[0]], flatCap ? c * r0 : a * R, flatCap ? d * r0 : v);
        this.vert(b, s, [x + c * r1, y + y1, z + d * r1], [c * n1[0], n1[1], d * n1[0]], flatCap ? c * r1 : a * R, flatCap ? d * r1 : v + L);
      }
      for (let k = 0; k < N; k++) { const q = i0 + k * 2; this.tri(b, q, q + 1, q + 3); this.tri(b, q, q + 3, q + 2); }
      v += L;
    }
  }
  cyl(s: Surf, x: number, y: number, z: number, r: number, h: number, o: { top?: number; seg?: number; caps?: boolean } = {}) {
    const t = o.top ?? r, e = this.near ? Math.min(0.012, r * 0.2, h * 0.2) : 0, prof: P2[] = [];
    if (o.caps) prof.push([0, 0], [r, 0]);
    prof.push([r, 0]);
    if (e > 0.002 && t > e) prof.push([t, h - e], [t - e, h]); else prof.push([t, h]);
    if (o.caps !== false) prof.push([0, h]);
    this.lathe(s, x, y, z, prof, o.seg);
  }
  ball(s: Surf, x: number, y: number, z: number, r: number, seg = 12, squash = 1) {
    const n = this.near ? Math.max(4, seg >> 1) : 3, prof: P2[] = [];
    for (let i = 0; i <= n; i++) { const a = (i / n - 0.5) * Math.PI; prof.push([Math.max(0, Math.cos(a) * r), Math.sin(a) * r * squash]); }
    this.lathe(s, x, y, z, prof, seg);
  }
  tube(s: Surf, path: V3[], r: number | number[], o: { seg?: number; caps?: boolean } = {}) {
    if (path.length < 2) return;
    const N = this.segs(o.seg ?? 8), g: V3[][] = [], ns: V3[][] = [];
    let X: V3 | null = null;
    for (let i = 0; i < path.length; i++) {
      const T = norm(sub(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)]));
      X = X ? norm(add(X, T, -dot(X, T))) : anyPerp(T);
      const Y = cross(T, X), rad = typeof r === 'number' ? r : r[i], row: V3[] = [], nr: V3[] = [];
      for (let k = 0; k <= N; k++) {
        const a = (k / N) * Math.PI * 2, n = add(X.map((q) => q * Math.cos(a)) as V3, Y, Math.sin(a));
        row.push(add(path[i], n, rad)); nr.push(n);
      }
      g.push(row); ns.push(nr);
    }
    this.grid(s, g, { normals: ns });
    if (o.caps ?? this.near) {
      this.face(s, g[0].slice(0, N), { toward: sub(path[0], path[1]) });
      this.face(s, g[g.length - 1].slice(0, N), { toward: sub(path[path.length - 1], path[path.length - 2]) });
    }
  }
  rod(s: Surf, a: V3, b: V3, r: number, seg = 8) { this.tube(s, [a, b], r, { seg }); }
  cable(s: Surf, a: V3, b: V3, sag: number, r = 0.008): V3[] {
    const n = this.near ? Math.max(4, Math.min(24, Math.round(len(sub(b, a)) / 0.8))) : 4;
    const pts = Array.from({ length: n + 1 }, (_, i) => catenary(a, b, sag, i / n));
    this.tube(s, pts, this.near ? r : r * 1.6, { seg: 4, caps: false });
    return pts;
  }
  prism(s: Surf, poly: P2[], y0: number, y1: number, top: Surf | null = s) {
    const sg = area2(poly) > 0 ? 1 : -1;
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length];
      this.face(s, [[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]], { toward: [(c[1] - a[1]) * sg, 0, -(c[0] - a[0]) * sg] });
    }
    if (!top) return;
    for (const t of THREE.ShapeUtils.triangulateShape(poly.map((p) => new THREE.Vector2(p[0], p[1])), [])) this.face(top, t.map((i): V3 => [poly[i][0], y1, poly[i][1]]), { toward: [0, 1, 0] });
  }
  extrude(s: Surf, poly: P2[], z0: number, z1: number) {
    const sg = area2(poly) > 0 ? 1 : -1, lo = Math.min(z0, z1), hi = Math.max(z0, z1);
    if (hi - lo > 1e-4) for (let i = 0; i < poly.length; i++) {
      const a = poly[i], c = poly[(i + 1) % poly.length];
      this.face(s, [[a[0], a[1], lo], [c[0], c[1], lo], [c[0], c[1], hi], [a[0], a[1], hi]], { toward: [(c[1] - a[1]) * sg, -(c[0] - a[0]) * sg, 0] });
    }
    for (const t of THREE.ShapeUtils.triangulateShape(poly.map((p) => new THREE.Vector2(p[0], p[1])), [])) {
      this.face(s, t.map((i): V3 => [poly[i][0], poly[i][1], lo]), { toward: [0, 0, -1] });
      if (hi - lo > 1e-4) this.face(s, t.map((i): V3 => [poly[i][0], poly[i][1], hi]), { toward: [0, 0, 1] });
    }
  }
  sweep(s: Surf, path: P2[], section: P2[], caps = true) {
    const rings = path.map((p, i) => {
      const a = path[Math.max(0, i - 1)], c = path[Math.min(path.length - 1, i + 1)];
      const d1 = i ? norm([p[0] - a[0], 0, p[1] - a[1]]) : norm([c[0] - p[0], 0, c[1] - p[1]]);
      const d2 = i < path.length - 1 ? norm([c[0] - p[0], 0, c[1] - p[1]]) : d1;
      const t = norm(add(d1, d2)), k = 1 / Math.max(0.5, dot(t, d1)), R: V3 = [-t[2], 0, t[0]];
      return section.map(([o, y]): V3 => [p[0] + R[0] * o * k, y, p[1] + R[2] * o * k]);
    });
    for (let i = 0; i + 1 < path.length; i++) {
      const d = norm([path[i + 1][0] - path[i][0], 0, path[i + 1][1] - path[i][1]]);
      for (let j = 0; j + 1 < section.length; j++) {
        const o = section[j + 1][0] - section[j][0], up = section[j + 1][1] - section[j][1];
        this.face(s, [rings[i][j], rings[i + 1][j], rings[i + 1][j + 1], rings[i][j + 1]], { toward: [-d[2] * up, -o, d[0] * up] });
      }
    }
    if (!caps) return;
    const n = path.length - 1;
    for (const t of THREE.ShapeUtils.triangulateShape(section.map((p) => new THREE.Vector2(p[0], p[1])), [])) {
      this.face(s, t.map((i) => rings[0][i]), { toward: [path[0][0] - path[1][0], 0, path[0][1] - path[1][1]] });
      this.face(s, t.map((i) => rings[n][i]), { toward: [path[n][0] - path[n - 1][0], 0, path[n][1] - path[n - 1][1]] });
    }
  }
  geometry(s: Surf, g: THREE.BufferGeometry) {
    if (!g.attributes.normal) g.computeVertexNormals();
    const P = g.attributes.position, N = g.attributes.normal, b = this.buf(s), i0 = b.pos.length / 3;
    for (let i = 0; i < P.count; i++) {
      const p: V3 = [P.getX(i), P.getY(i), P.getZ(i)], n: V3 = [N.getX(i), N.getY(i), N.getZ(i)];
      const flat = Math.abs(n[1]) > 0.7;
      this.vert(b, s, p, n, flat || Math.abs(n[2]) > Math.abs(n[0]) ? p[0] : p[2], flat ? p[2] : p[1]);
    }
    const I = g.index, count = I ? I.count : P.count;
    for (let i = 0; i + 2 < count; i += 3) this.tri(b, i0 + (I ? I.getX(i) : i), i0 + (I ? I.getX(i + 1) : i + 1), i0 + (I ? I.getX(i + 2) : i + 2));
  }

   
  shrub(x: number, y: number, z: number, rx: number, ry: number, rz = rx, o: { color?: number; bloom?: number; leafSize?: number } = {}) {
    const base = leaf(o.color ?? 0x3f5a2a), R = this.vary, L = o.leafSize ?? 0.13;
    const vol = (rx * ry + ry * rz + rx * rz) / 3, count = Math.min(420, Math.round((vol * 2.2) / (L * L) * 1.6));
    this.core(shade(base, 0.5), x, y, z, rx * (this.near ? 0.72 : 0.95), ry * (this.near ? 0.72 : 0.95), rz * (this.near ? 0.72 : 0.95));
    if (!this.near) return;
    for (let i = 0; i < count; i++) {
      const a = R() * Math.PI * 2, h = R() * 1.4 - 0.4, q = Math.sqrt(1 - h * h), f = 0.62 + R() * 0.4;
      const d: V3 = [Math.cos(a) * q, h, Math.sin(a) * q], c: V3 = [x + d[0] * rx * f, y + d[1] * ry * f, z + d[2] * rz * f];
      const flower = o.bloom !== undefined && R() < 0.25;
      const sf = flower ? shade(leaf(o.bloom!), 0.8 + R() * 0.35) : shade(base, 0.7 + R() * 0.6);
      const t = norm([d[0] + R() - 0.5, d[1] * 0.5 + (R() - 0.6), d[2] + R() - 0.5]), w = anyPerp(t), l = L * (0.7 + R() * 0.6) * (flower ? 0.5 : 1);
      const up: V3 = [0, l * 0.15, 0], tip = add(add(c, t, l), up), mid = add(c, t, l * 0.45);
      const ao = 0.45 + (f - 0.62) * 1.6 + h * 0.15;
      const W = l * (flower ? 0.55 : 0.32);
      this.face(sf, [add(c, t, -l * 0.3), add(mid, w, W), tip, add(mid, w, -W)], { toward: d, soft: [d, d, d, d], ao: [ao * 0.7, ao, ao * 1.15, ao] });
    }
  }
  private core(s: Surf, x: number, y: number, z: number, rx: number, ry: number, rz: number) {
    const n = this.near ? 8 : 6, m = this.near ? 4 : 3, ph = this.vary() * 6, g: V3[][] = [], ns: V3[][] = [];
    for (let j = 0; j <= m; j++) {
      const e = (j / m - 0.5) * Math.PI, row: V3[] = [], nr: V3[] = [];
      for (let i = 0; i <= n; i++) {
        const a = ((i % n) / n) * Math.PI * 2, k = 0.85 + 0.2 * Math.sin(a * 3 + ph + j * 1.7), d: V3 = [Math.cos(a) * Math.cos(e), Math.sin(e), -Math.sin(a) * Math.cos(e)];
        row.push([x + d[0] * rx * k, y + d[1] * ry * (j === 0 || j === m ? 1 : k), z + d[2] * rz * k]); nr.push(d);
      }
      g.push(row); ns.push(nr);
    }
    this.grid(s, g, { normals: ns });
  }
  tuft(x: number, y: number, z: number, h: number, spread = h * 0.6, color = 0x5d7438) {
    const R = this.vary, base = leaf(color), count = this.near ? Math.min(60, Math.round(18 + h * 40)) : 7, b = this.buf(base);
    for (let i = 0; i < count; i++) {
      const a = R() * Math.PI * 2, c = Math.cos(a), d = Math.sin(a), reach = spread * (0.3 + R() * 0.9), H = h * (0.6 + R() * 0.5) * (1.15 - (reach / spread) * 0.4);
      const w = (this.near ? 0.012 : 0.05) * (0.7 + h * 0.5), s = shade(base, 0.75 + R() * 0.5), n = norm([c, 1.5, d]), steps = this.near ? 3 : 1;
      let prev = -1;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps, o = 0.03 + reach * t * t, p: V3 = [x + c * o, y + H * (1.6 * t - 0.6 * t * t), z + d * o], k = w * (1 - t * 0.95);
        const i0 = this.vert(b, s, [p[0] - d * k, p[1], p[2] + c * k], n, 0, t, 0.4 + t * 0.7);
        this.vert(b, s, [p[0] + d * k, p[1], p[2] - c * k], n, 1, t, 0.4 + t * 0.7);
        if (prev >= 0) { this.tri(b, prev, prev + 1, i0 + 1); this.tri(b, prev, i0 + 1, i0); }
        prev = i0;
      }
    }
  }

  spray(kind: Spray, color: number | Surf, foot: V3, up: V3, across: V3, w: number, o: { soft?: V3; ao?: [number, number] } = {}) {
    const s = { ...(typeof color === 'number' ? leaf(color) : color), key: '@spray' }, b = this.buf(s), i = SPRAYS.indexOf(kind);
    const u0 = (i % 2) / 2, v0 = 0.5 - (i >> 1) / 2, h = add([0, 0, 0], norm(across), w / 2), top = add(foot, up);
    const n = o.soft ?? norm(add(norm(cross(across, up)), [0, 1.5, 0])), [a0, a1] = o.ao ?? [0.6, 1.1], off = this.off;
    this.off = [0, 0];
    const q = this.vert(b, s, add(foot, h, -1), n, u0, v0, a0);
    this.vert(b, s, add(foot, h), n, u0 + 0.5, v0, a0); this.vert(b, s, add(top, h), n, u0 + 0.5, v0 + 0.5, a1); this.vert(b, s, add(top, h, -1), n, u0, v0 + 0.5, a1);
    this.off = off;
    this.tri(b, q, q + 1, q + 2); this.tri(b, q, q + 2, q + 3);
  }
  bush(x: number, y: number, z: number, rx: number, ry: number, rz = rx, o: { color?: number; bloom?: number; fine?: boolean; size?: number } = {}) {
    const base = leaf(o.color ?? 0x56783a), kind = o.fine ? 'fine' : 'leaf', R = this.vary;
    const area = 4 * Math.PI * (((rx * ry) ** 1.6 + (rx * rz) ** 1.6 + (ry * rz) ** 1.6) / 3) ** (1 / 1.6);
    const L = Math.max(o.size ?? Math.min(0.7, Math.max(0.22, Math.min(rx, ry, rz) * 1.1)), Math.sqrt(area / (this.near ? 40 : 8))) * (this.near ? 1 : 1.25);
    const count = Math.max(this.near ? 7 : 4, Math.min(this.near ? 160 : 24, Math.round((area * 3.2) / (L * L))));
    if (this.near || rx > 0.5) this.core(shade(base, 0.4), x, y - ry * 0.1, z, rx * 0.72, ry * 0.68, rz * 0.72);
    const card = (k: Spray, s: Surf, f: number, l: number, lift: number, ao: number) => {
      const a = R() * Math.PI * 2, h = R() * (1.3 - lift) - 0.3 + lift, q = Math.sqrt(Math.max(0, 1 - h * h)), d: V3 = [Math.cos(a) * q, h, Math.sin(a) * q];
      const c: V3 = [x + d[0] * rx * f, y + d[1] * ry * f, z + d[2] * rz * f];
      const face = norm([d[0] + (R() - 0.5) * 1.3, d[1] + (R() - 0.2) * 1.1, d[2] + (R() - 0.5) * 1.3]), e = R() * 6.283;
      const p = anyPerp(face), r = cross(face, p), up = add(add([0, 0, 0], p, Math.cos(e) * l), r, Math.sin(e) * l);
      const light = ao * (0.85 + h * 0.25);
      this.spray(k, s, add(c, up, -0.5), up, cross(up, face), l, { soft: norm(add(d, [0, 0.35, 0])), ao: [light, light] });
    };
    for (let i = 0; i < count; i++) { const f = 0.6 + R() * 0.3; card(kind, shade(base, 0.8 + R() * 0.45), f, L * (0.8 + R() * 0.4), 0, 0.7 + (f - 0.6) * 1.6); }
    if (o.bloom !== undefined) for (let i = 0, n = Math.ceil(count * 0.6); i < n; i++) card('bloom', shade(leaf(o.bloom), 0.85 + R() * 0.25), 0.95, L * 0.6, 0.15, 1.15);
  }
  grass(x: number, y: number, z: number, h: number, spread = h * 0.6, color = 0x6a8240) {
    const R = this.vary, n = this.near ? 5 : 2, a0 = R() * 3.14;
    for (let i = 0; i < n; i++) {
      const a = a0 + (i / n) * Math.PI, c = Math.cos(a), d = Math.sin(a), H = h * (0.9 + R() * 0.2), t = (R() - 0.5) * 0.3 * H;
      this.spray('grass', shade(leaf(color), 0.85 + R() * 0.35), [x, y - 0.02, z], [-d * t, H, c * t], [c, 0, d], Math.max(spread * 2.4, H * 0.8), { soft: norm([-d * 0.4, 1, c * 0.4]), ao: [0.55, 1.2] });
    }
  }

  

  label(spec: Label, x: number, y: number, z: number, w: number, h: number, back = false) {
    if (!this.near && h < 0.35) return;
    this.labels.push({ spec, aspect: Math.round((w / h) * 10) / 10, p: this.quad(x, y, z, w, h, back) });
  }
  picture(spec: Picture, x: number, y: number, z: number, w: number, h: number, back = false) { this.pictures.push({ spec, p: this.quad(x, y, z, w, h, back) }); }
  pictureOn(spec: Picture, p: [V3, V3, V3, V3], crop?: Crop) { this.pictures.push({ spec, p: p.map((q) => this.world(q)), crop }); }
  private quad(x: number, y: number, z: number, w: number, h: number, back: boolean) {
    const d = back ? w / 2 : -w / 2;
    return ([[x - d, y - h / 2, z], [x + d, y - h / 2, z], [x + d, y + h / 2, z], [x - d, y + h / 2, z]] as V3[]).map((p) => this.world(p));
  }
  model(id: string, x = 0, y = 0, z = 0, yaw = 0, scale: number | V3 = 1, shadow?: boolean): boolean {
    if (!this.hasModel(id)) return false;
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    this.models.push({ id, scale: Math.max(...s), shadow, m: this.m.clone().multiply(new THREE.Matrix4().makeRotationY(yaw).scale(new THREE.Vector3(...s)).setPosition(x, y, z)).toArray() });
    return true;
  }

  get triangles() { let n = (this.labels.length + this.pictures.length) * 2; for (const b of this.bufs.values()) n += b.idx.length / 3; return n; }
}

export const catenary = (a: V3, b: V3, sag: number, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 4 * sag * t * (1 - t), a[2] + (b[2] - a[2]) * t];
export const area2 = (p: P2[]) => { let s = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) s += p[j][0] * p[i][1] - p[i][0] * p[j][1]; return s / 2; };
