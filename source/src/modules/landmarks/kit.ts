
import { ShapeUtils, Vector2 } from 'three/webgpu';
import type { Polygon, XZ } from '../../core/data.ts';
import { curtainLight, curtainShift, drawn, fitsPane, lightFace, roomLight } from './glass/glass.ts';

export type V3 = [number, number, number];
export type P2 = [number, number];

export const SURFACES = {
  plain: 0, brick: 1, stone: 2, rough: 3, concrete: 4, slate: 5, tile: 6, metal: 7, glass: 8,
  wood: 9, grass: 10, soil: 11, pavers: 12, facade: 13, curtain: 14, seats: 15, bronze: 16, foliage: 17,
} as const;
export const PANE = 18;
export const SPRAY = 19, SPRAY_MARK = 2;
export const isSpray = (srf: ArrayLike<number>, v: number) => srf[v * 4] === SURFACES.foliage && srf[v * 4 + 1] >= SPRAY_MARK;
export type Surface = keyof typeof SURFACES;
export const TILE: Record<Surface, number> = {
  plain: 4, brick: 2.4, stone: 4.8, rough: 3.2, concrete: 6, slate: 3, tile: 3, metal: 4, glass: 8,
  wood: 2, grass: 6, soil: 4, pavers: 4, facade: 1, curtain: 1, seats: 4, bronze: 2, foliage: 3,
};

export interface Mat { s: Surface; c: number; r?: number; m?: number; glow?: number }
export const mat = (s: Surface, c: number, o: Omit<Mat, 's' | 'c'> = {}): Mat => ({ s, c, ...o });
const ROUGH: Partial<Record<Surface, number>> = { glass: 0.12, curtain: 0.15, metal: 0.42, bronze: 0.38, slate: 0.6, tile: 0.6, seats: 0.5, wood: 0.6 };
const METAL: Partial<Record<Surface, number>> = { glass: 0.55, curtain: 0.5, metal: 0.6, bronze: 0.75 };

export const M = {
  trim: mat('plain', 0xd2c7ad),
  slate: mat('slate', 0x55575c),
  membrane: mat('concrete', 0x8d8b86),
  concrete: mat('concrete', 0xa9a59c),
  glass: mat('glass', 0x3a4a58),
  frame: mat('plain', 0xe6e2d8, { r: 0.5 }),
  darkFrame: mat('plain', 0x2c2a28, { r: 0.5, m: 0.3 }),
  iron: mat('plain', 0x232426, { r: 0.45, m: 0.6 }),
  steel: mat('plain', 0x9a9da0, { r: 0.4, m: 0.7 }),
  bronze: mat('bronze', 0x6b5a3c),
  copper: mat('metal', 0x6f9a86, { r: 0.55, m: 0.3 }),
  wood: mat('wood', 0x5a3a24),
  lamp: mat('plain', 0xfff0d0, { glow: 3 }),
  orange: mat('plain', 0xe84a27, { r: 0.6 }),
  white: mat('plain', 0xe8e6e0, { r: 0.6 }),
  shadow: mat('plain', 0x15130f),
};

export const mix = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s;
  return ch(16) | ch(8) | ch(0);
};
export const shade = (c: number, f: number) => (f < 1 ? mix(0, c, f) : mix(c, 0xffffff, f - 1));
export const tint = (m: Mat, f: number): Mat => ({ ...m, c: shade(m.c, f) });

export interface SignSpec { text: string; fg?: number; bg?: number | null; font?: 'serif' | 'sans' | 'bold' | 'italic'; glow?: number }
export interface SignQuad { spec: SignSpec; aspect: number; p: V3[] }

export class MeshBuf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; srf: number[] = []; idx: number[] = [];
  get count() { return this.pos.length / 3; }
  get triangles() { return this.idx.length / 3; }
}

type Xf = number[];
const I: Xf = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
function mul(A: Xf, B: Xf): Xf {
  const o: number[] = new Array(12);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++)
    o[r * 4 + c] = A[r * 4] * B[c] + A[r * 4 + 1] * B[4 + c] + A[r * 4 + 2] * B[8 + c] + (c === 3 ? A[r * 4 + 3] : 0);
  return o;
}

const lin = (v: number) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const colCache = new Map<number, V3>();
function rgb(c: number): V3 {
  let v = colCache.get(c);
  if (!v) colCache.set(c, (v = [lin((c >> 16) & 255), lin((c >> 8) & 255), lin(c & 255)]));
  return v;
}

export function area(r: XZ[]) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}
export function inside(r: XZ[], x: number, z: number) {
  let o = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, zi] = r[i], [xj, zj] = r[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) o = !o;
  }
  return o;
}
export const inPoly = (p: Polygon, x: number, z: number) => inside(p[0], x, z) && !p.slice(1).some((h) => inside(h, x, z));
export const rect = (x0: number, z0: number, x1: number, z1: number): XZ[] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
export const circle = (cx: number, cz: number, r: number, n = 24, rz = r, a0 = 0): XZ[] =>
  Array.from({ length: n }, (_, i) => [cx + Math.cos(a0 + (i / n) * Math.PI * 2) * r, cz + Math.sin(a0 + (i / n) * Math.PI * 2) * rz]);

export function triangulate(poly: Polygon): { pts: XZ[]; tris: number[][] } {
  const rings = poly.map((r) => r.map(([x, y]) => new Vector2(x, y)));
  const tris = ShapeUtils.triangulateShape(rings[0], rings.slice(1));
  return { pts: rings.flat().map((p) => [p.x, p.y] as XZ), tris };
}

export function clean(r: XZ[], tol = 0.05): XZ[] {
  const o = r.filter((p, i) => { const q = r[(i + 1) % r.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02; });
  let changed = true;
  while (changed && o.length > 3) {
    changed = false;
    for (let i = 0; i < o.length && o.length > 3; i++) {
      const a = o[(i + o.length - 1) % o.length], b = o[i], c = o[(i + 1) % o.length];
      const dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
      if (Math.abs((b[0] - a[0]) * dz - (b[1] - a[1]) * dx) / l < tol) { o.splice(i, 1); changed = true; i--; }
    }
  }
  return o;
}

export function offset(r: XZ[], d: number): XZ[] {
  const s = area(r) > 0 ? 1 : -1, n = r.length;
  return r.map((p, i) => {
    const a = r[(i + n - 1) % n], c = r[(i + 1) % n];
    const nrm = (u: XZ, v: XZ): XZ => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1; return [((v[1] - u[1]) / l) * s, (-(v[0] - u[0]) / l) * s]; };
    const n1 = nrm(a, p), n2 = nrm(p, c);
    const k = d / Math.max(0.35, 1 + n1[0] * n2[0] + n1[1] * n2[1]);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k];
  });
}

export type Side = 'N' | 'S' | 'E' | 'W';

export interface Door { edge: Edge; u: number; main: boolean; name?: string; kind?: string; done: boolean; at: XZ; home: Edge;   raw?: XZ }

export class Edge {
  a: XZ; b: XZ; len: number; dx: number; dz: number; nx: number; nz: number; side: Side; doors: Door[] = [];
  constructor(a: XZ, b: XZ) {
    this.a = a; this.b = b;
    this.len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
    this.dx = (b[0] - a[0]) / this.len; this.dz = (b[1] - a[1]) / this.len;
    this.nx = -this.dz; this.nz = this.dx;
    this.side = Math.abs(this.nx) > Math.abs(this.nz) ? (this.nx > 0 ? 'E' : 'W') : this.nz > 0 ? 'S' : 'N';
  }
  at(u: number, d = 0): XZ { return [this.a[0] + this.dx * u + this.nx * d, this.a[1] + this.dz * u + this.nz * d]; }
  get mid(): XZ { return this.at(this.len / 2); }
  u(x: number, z: number) { return (x - this.a[0]) * this.dx + (z - this.a[1]) * this.dz; }
  sub(u0: number, u1: number) {
    const e = new Edge(this.at(u0), this.at(u1));
    e.doors = this.doors.filter((d) => d.u >= u0 && d.u <= u1).map((d) => ({ ...d, u: d.u - u0, edge: e }));
    return e;
  }
  clear(u: number, w: number, pad = 1.6) { return this.doors.every((d) => Math.abs(d.u - u) > w / 2 + pad); }
}

export function edgesOf(poly: Polygon | XZ[]): Edge[] {
  const P: Polygon = typeof poly[0][0] === 'number' ? [poly as XZ[]] : (poly as Polygon);
  const out: Edge[] = [];
  P.forEach((r0, ri) => {
    const r = (area(r0) > 0) === (ri === 0) ? [...r0].reverse() : r0;
    for (let i = 0; i < r.length; i++) out.push(new Edge(r[i], r[(i + 1) % r.length]));
  });
  return out;
}
export function sides(x0: number, z0: number, x1: number, z1: number): Record<Side, Edge> {
  return Object.fromEntries(edgesOf(rect(x0, z0, x1, z1)).map((e) => [e.side, e])) as Record<Side, Edge>;
}

export interface WinOpts {
  w?: number; h?: number; frame?: Mat; glass?: Mat; trim?: Mat | null; sill?: boolean; head?: 'flat' | 'arch' | 'key' | 'none';
    cols?: number; rows?: number; lit?: number; depth?: number;
}
export interface FacadeOpts extends WinOpts {
    floors?: number[]; storey?: number; bay?: number; margin?: number;
  sillH?: number; band?: Mat | null; pier?: Mat | null; pierW?: number; group?: number; skip?: (u: number, floor: number) => boolean;
}
export interface CurtainOpts { u0?: number; u1?: number; glass?: Mat; frame?: Mat; bay?: number; row?: number; d?: number; lit?: number; clear?: boolean | number }
export interface DoorOpts { w?: number; h?: number; y?: number; leaf?: Mat; trim?: Mat; arch?: boolean; double?: boolean; canopy?: boolean; lamps?: boolean; steps?: boolean }

export class Kit {
  readonly buf = new MeshBuf();
  readonly signs: SignQuad[] = [];
  readonly lamps: { p: V3; c: number; i: number; r: number }[] = [];
  readonly clear = { pos: [] as number[], nor: [] as number[], col: [] as number[] };
  readonly col = { pos: [] as number[], idx: [] as number[] };
  readonly lod: number;
  readonly rnd: () => number;
  private readonly seed: number;
  sink = 0;
  ao = 0.28;
  groundAt: (x: number, z: number) => number = () => 0;
  drape = false;
  private feet: [V3, V3, V3][] = [];
  private xf: Xf = I;
  private stack: Xf[] = [];
  private flip = false;

  constructor(lod = 0, seed = 1) {
    this.lod = lod;
    this.seed = seed;
    let s = seed >>> 0 || 1;
    this.rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  get hi() { return this.lod === 0; }
  get mid() { return this.lod <= 1; }
  get lo() { return this.lod === 2; }
  pick<T>(a: T, b: T, c: T): T { return this.lod === 0 ? a : this.lod === 1 ? b : c; }

  private push(m: Xf, fn: () => void) {
    this.stack.push(this.xf);
    this.xf = mul(this.xf, m);
    const f = this.flip;
    this.flip = det(this.xf) < 0;
    fn();
    this.xf = this.stack.pop()!;
    this.flip = f;
  }
  at(x: number, y: number, z: number, yaw: number, fn: () => void, s: number | V3 = 1) {
    const c = Math.cos(yaw), n = Math.sin(yaw), [sx, sy, sz] = typeof s === 'number' ? [s, s, s] : s;
    this.push([c * sx, 0, n * sz, x, 0, sy, 0, y, -n * sx, 0, c * sz, z], fn);
  }
  rotX(a: number, fn: () => void) { const c = Math.cos(a), s = Math.sin(a); this.push([1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0], fn); }
  rotZ(a: number, fn: () => void) { const c = Math.cos(a), s = Math.sin(a); this.push([c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0], fn); }
  on(e: Edge, fn: () => void, y = 0) { this.push([e.dx, 0, e.nx, e.a[0], 0, 1, 0, y, e.dz, 0, e.nz, e.a[1]], fn); }
  face(x: number, z: number, nx: number, nz: number, fn: () => void, y = 0) { this.at(x, y, z, Math.atan2(nx, nz), fn); }
  world(p: V3): V3 {
    const m = this.xf;
    return [m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3], m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7], m[8] * p[0] + m[9] * p[1] + m[10] * p[2] + m[11]];
  }

  private vert(p: V3, n: V3, u: number, v: number, m: Mat, k = 1) {
    const b = this.buf, x = this.xf, c = rgb(m.c);
    const wx = x[0] * p[0] + x[1] * p[1] + x[2] * p[2] + x[3], wy = x[4] * p[0] + x[5] * p[1] + x[6] * p[2] + x[7], wz = x[8] * p[0] + x[9] * p[1] + x[10] * p[2] + x[11];
    let nx = x[0] * n[0] + x[1] * n[1] + x[2] * n[2], ny = x[4] * n[0] + x[5] * n[1] + x[6] * n[2], nz = x[8] * n[0] + x[9] * n[1] + x[10] * n[2];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const fy = this.sink && wy < -2.9 + this.sink ? wy - this.sink : wy;
    let f = k;
    if (this.ao && Math.abs(ny) < 0.7) f *= 1 - this.ao * Math.max(0, 1 - Math.max(wy - this.sink, 0) / 3);
    if (ny < -0.5) f *= 0.8;
    b.pos.push(wx, fy, wz); b.nor.push(nx, ny, nz); b.uv.push(u, v);
    b.col.push(c[0] * f, c[1] * f, c[2] * f);
    b.srf.push(SURFACES[m.s], m.r ?? ROUGH[m.s] ?? 0.85, m.m ?? METAL[m.s] ?? 0, m.glow ?? 0);
    return b.count - 1;
  }
  private tri(a: number, b: number, c: number) { if (this.flip) this.buf.idx.push(a, c, b); else this.buf.idx.push(a, b, c); }

  poly(m: Mat, pts: V3[], uvs?: P2[], k = 1) {
    let nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]);
    }
    const l = Math.hypot(nx, ny, nz);
    if (l < 1e-9) return;
    const n: V3 = [nx / l, ny / l, nz / l];
    const t: V3 = Math.abs(n[1]) > 0.999 ? [1, 0, 0] : norm([n[2], 0, -n[0]]);
    const bt = cross(n, t), s = 1 / TILE[m.s];
    const base = this.buf.count;
    if (!uvs && m.s === 'glass' && Math.abs(n[1]) < 0.3 && this.pane(m, pts, n, t, k, base)) return;
    pts.forEach((p, i) => {
      if (uvs) this.vert(p, n, uvs[i][0], uvs[i][1], m, k);
      else this.vert(p, n, dot(p, t) * s, dot(p, bt) * s, m, k);
    });
    if (!uvs && m.s === 'glass') lightFace(this.buf, base, m, false, this.seed);
    for (let i = 1; i < pts.length - 1; i++) this.tri(base, base + i, base + i + 1);
  }
  private pane(m: Mat, pts: V3[], n: V3, t: V3, k: number, base: number) {
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const p of pts) { const u = dot(p, t); u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, p[1]); v1 = Math.max(v1, p[1]); }
    const w = u1 - u0, h = v1 - v0;
    if (!fitsPane(w, h, m)) return false;
    for (const p of pts) this.vert(p, n, (0.02 + (0.96 * (dot(p, t) - u0)) / w) / 4, (0.02 + (0.96 * (p[1] - v0)) / h) / 4, m, k);
    for (let i = base; i < this.buf.count; i++) this.buf.srf[i * 4] = PANE;
    lightFace(this.buf, base, m, true, this.seed);
    for (let i = 1; i < pts.length - 1; i++) this.tri(base, base + i, base + i + 1);
    return true;
  }
  quad(m: Mat, a: V3, b: V3, c: V3, d: V3, uvs?: P2[]) { this.poly(m, [a, b, c, d], uvs); }
  quad2(m: Mat, a: V3, b: V3, c: V3, d: V3) { this.quad(m, a, b, c, d); this.quad(m, d, c, b, a); }
  polyTo(m: Mat, pts: V3[], toward: V3) {
    const n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
    this.poly(m, dot(n, toward) < 0 ? [...pts].reverse() : pts);
  }

  grid(m: Mat, rows: V3[][], o: { wrap?: boolean; flip?: boolean; flat?: boolean; uv?: [number, number] } = {}) {
    const R = rows.length, C = rows[0].length;
    if (o.flat) {
      for (let j = 0; j < R - 1; j++) for (let i = 0; i < C - 1; i++) {
        const q = [rows[j][i], rows[j][i + 1], rows[j + 1][i + 1], rows[j + 1][i]];
        this.poly(m, o.flip ? q.reverse() : q);
      }
      return;
    }
    const s = 1 / TILE[m.s], base = this.buf.count;
    let vacc = 0;
    for (let j = 0; j < R; j++) {
      if (j) vacc += dist(rows[j][0], rows[j - 1][0]) || dist(rows[j][C >> 1], rows[j - 1][C >> 1]);
      let uacc = 0;
      for (let i = 0; i < C; i++) {
        if (i) uacc += dist(rows[j][i], rows[j][i - 1]);
        const ip = o.wrap && i === 0 ? C - 2 : Math.max(i - 1, 0), inx = o.wrap && i === C - 1 ? 1 : Math.min(i + 1, C - 1);
        let du = sub(rows[j][inx], rows[j][ip]);
        if (dot(du, du) < 1e-12) { const jj = j === 0 ? 1 : j - 1; du = sub(rows[jj][inx], rows[jj][ip]); }
        const dv = sub(rows[Math.min(j + 1, R - 1)][i], rows[Math.max(j - 1, 0)][i]);
        let n = norm(cross(du, dv));
        if (o.flip) n = [-n[0], -n[1], -n[2]];
        if (o.uv) this.vert(rows[j][i], n, (i / (C - 1)) * o.uv[0], (j / (R - 1)) * o.uv[1], m);
        else this.vert(rows[j][i], n, uacc * s, vacc * s, m);
      }
    }
    for (let j = 0; j < R - 1; j++) for (let i = 0; i < C - 1; i++) {
      const a = base + j * C + i, b = a + 1, c = a + C + 1, d = a + C;
      if (o.flip) { this.tri(a, c, b); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(a, c, d); }
    }
  }

   
  box(m: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, skip = 'b', top?: Mat) {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    const h = (c: string) => !skip.includes(c);
    const ys = this.splitAt(y0, y1), sides = (lo: number, hi: number) => {
      if (h('s')) this.quad(m, [x0, lo, z1], [x1, lo, z1], [x1, hi, z1], [x0, hi, z1]);
      if (h('n')) this.quad(m, [x1, lo, z0], [x0, lo, z0], [x0, hi, z0], [x1, hi, z0]);
      if (h('e')) this.quad(m, [x1, lo, z1], [x1, lo, z0], [x1, hi, z0], [x1, hi, z1]);
      if (h('w')) this.quad(m, [x0, lo, z0], [x0, lo, z1], [x0, hi, z1], [x0, hi, z0]);
    };
    if (ys > y0 && Math.min(x1 - x0, z1 - z0) > 1) { sides(y0, ys); sides(ys, y1); } else sides(y0, y1);
    if (h('t')) this.quad(top ?? m, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
    if (h('b')) this.quad(m, [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
  }
  private splitAt(y0: number, y1: number) {
    if (!this.drape || !this.ao || !this.mid || y1 - y0 < 5) return y0;
    const ys = (3 + this.sink - this.xf[7]) / (this.xf[5] || 1);
    return ys > y0 + 2 && ys < y1 - 1 ? ys : y0;
  }
  cbox(m: Mat, x: number, y: number, z: number, w: number, h: number, d: number, skip = 'b') { this.box(m, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, skip); }
  panel(m: Mat, x0: number, y0: number, x1: number, y1: number, z = 0.02, uvs?: P2[]) { this.quad(m, [x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], uvs); }
  relief(m: Mat, x0: number, y0: number, x1: number, y1: number, d: number, z0 = 0) {
    if (this.lo) return this.panel(m, Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1), z0 + Math.max(d, 0.05));
    this.box(m, x0, y0, z0, x1, y1, z0 + d, this.hi ? 'n' : 'nb');
  }

  cap(m: Mat, poly: Polygon | XZ[], y: number, down = false) {
    const { pts, tris } = triangulate(asPoly(poly)), s = 1 / TILE[m.s], n: V3 = [0, down ? -1 : 1, 0], base = this.buf.count;
    for (const [x, z] of pts) this.vert([x, y, z], n, x * s, -z * s, m);
    for (const [a, b, c] of tris) {
      const up = (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]) < 0;
      if (up !== down) this.tri(base + a, base + b, base + c); else this.tri(base + a, base + c, base + b);
    }
  }
  prism(m: Mat, poly: Polygon | XZ[], y0: number, y1: number, top: Mat | null = m, bottom = false) {
    const P = asPoly(poly);
    for (const e of edgesOf(P)) this.wall(m, e, y0, y1);
    if (top) this.cap(top, P, y1);
    if (bottom) this.cap(m, P, y0, true);
  }
  wall(m: Mat, e: Edge, y0: number, y1: number, d = 0) {
    const a = e.at(0, d), b = e.at(e.len, d);
    if (this.ao && y0 < 1 && y1 > 4 && this.mid) {
      const ym = Math.max(y0, 0) + 3;
      this.quad(m, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], ym, b[1]], [a[0], ym, a[1]]);
      y0 = ym;
    }
    this.quad(m, [a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]);
  }
  band(m: Mat, poly: Polygon | XZ[], y0: number, y1: number, d = 0.2) {
    const P = asPoly(poly);
    P.forEach((r, i) => {
      const o = offset(r, i ? -d : d);
      for (const e of edgesOf(i ? [[[1e6, 1e6], [1e6 + 1, 1e6], [1e6, 1e6 + 1]], o] : o).slice(i ? 3 : 0)) this.wall(m, e, y0, y1);
      if (this.lo) return;
      for (let k = 0; k < r.length; k++) {
        const k2 = (k + 1) % r.length, A = r[k], B = r[k2], C = o[k2], D = o[k];
        this.polyTo(m, [[A[0], y1, A[1]], [B[0], y1, B[1]], [C[0], y1, C[1]], [D[0], y1, D[1]]], [0, 1, 0]);
        if (y0 > 0.5) this.polyTo(m, [[A[0], y0, A[1]], [B[0], y0, B[1]], [C[0], y0, C[1]], [D[0], y0, D[1]]], [0, -1, 0]);
      }
    });
  }
  parapet(m: Mat, r: XZ[], y: number, h = 0.9, t = 0.35) {
    if (this.lo) return;
    const inner = offset(r, -t);
    this.prism(m, [r, inner], y, y + h);
  }

  lathe(m: Mat, x: number, y: number, z: number, prof: P2[], seg = 16, o: { flat?: boolean; a0?: number; a1?: number; sz?: number; cap?: boolean } = {}) {
    const n = Math.max(o.flat ? 3 : 5, Math.round(seg * this.pick(1, 0.6, 0.35)));
    const N = o.flat && seg <= 8 ? seg : n, a0 = o.a0 ?? 0, a1 = o.a1 ?? Math.PI * 2, sz = o.sz ?? 1;
    const rows = prof.map(([r, h]) => Array.from({ length: N + 1 }, (_, i): V3 => { const a = a0 + ((a1 - a0) * i) / N; return [x + Math.cos(a) * r, y + h, z - Math.sin(a) * r * sz]; }));
    this.grid(m, rows, { wrap: a1 - a0 > 6.28, flat: o.flat });
    if (o.cap) {
      if (prof[prof.length - 1][0] > 0) this.poly(m, rows[rows.length - 1].slice(0, N));
    }
  }
  cyl(m: Mat, x: number, y: number, z: number, r: number, h: number, seg = 12, r1 = r, flat = false) {
    this.lathe(m, x, y, z, [[r, 0], [r1, h]], seg, { flat, cap: r1 > 0 });
  }
  cone(m: Mat, x: number, y: number, z: number, r: number, h: number, seg = 12, flat = false) { this.lathe(m, x, y, z, [[r, 0], [0, h]], seg, { flat }); }
  ball(m: Mat, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 12) {
    const n = this.pick(Math.max(4, seg >> 1), Math.max(3, seg >> 2), 3);
    const prof: P2[] = Array.from({ length: n + 1 }, (_, i) => { const a = -Math.PI / 2 + (Math.PI * i) / n; return [Math.cos(a) * rx, Math.sin(a) * ry]; });
    this.lathe(m, x, y, z, prof, seg, { sz: rz / rx });
  }
  dome(m: Mat, x: number, y: number, z: number, r: number, h = r, seg = 24, rz = r) {
    const n = this.pick(10, 6, 4);
    this.lathe(m, x, y, z, Array.from({ length: n + 1 }, (_, i): P2 => { const a = (Math.PI / 2) * (i / n); return [Math.cos(a) * r, Math.sin(a) * h]; }), seg, { sz: rz / r });
  }
  tube(m: Mat, path: V3[], r: number | number[], seg = 8, caps = true) {
    const N = Math.max(3, Math.round(seg * this.pick(1, 0.6, 0.4)));
    let up: V3 = [0, 0, 1];
    const rows: V3[][] = path.map((p, j) => {
      const t = norm(sub(path[Math.min(j + 1, path.length - 1)], path[Math.max(j - 1, 0)]));
      if (Math.abs(dot(t, up)) > 0.95) up = [1, 0, 0];
      const a = norm(cross(t, up)), b = cross(t, a);
      up = scale(b, -1);
      const rr = typeof r === 'number' ? r : r[j];
      return Array.from({ length: N + 1 }, (_, i): V3 => { const q = (i / N) * Math.PI * 2, c = Math.cos(q) * rr, s = Math.sin(q) * rr; return [p[0] + a[0] * c + b[0] * s, p[1] + a[1] * c + b[1] * s, p[2] + a[2] * c + b[2] * s]; });
    });
    this.grid(m, rows, { wrap: true });
    if (caps && this.mid) { this.poly(m, rows[0].slice(0, N).reverse()); this.poly(m, rows[rows.length - 1].slice(0, N)); }
  }
  beam(m: Mat, a: V3, b: V3, w: number, h = w) {
    const t = norm(sub(b, a)), ref: V3 = Math.abs(t[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    const s = norm(cross(t, ref)), S = scale(s, w / 2), U = scale(cross(s, t), h / 2);
    const ring = (p: V3): V3[] => [add(add(p, S), U), add(add(p, scale(S, -1)), U), add(add(p, scale(S, -1)), scale(U, -1)), add(add(p, S), scale(U, -1))];
    const A = ring(a), B = ring(b);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4, c = scale(add(A[i], A[j]), 0.5);
      this.polyTo(m, [A[i], A[j], B[j], B[i]], sub(c, a));
    }
    if (this.hi) { this.polyTo(m, A, scale(t, -1)); this.polyTo(m, B, t); }
  }

  extrude(m: Mat, outline: P2[], z0: number, z1: number, holes: P2[][] = [], back = false) {
    const { pts, tris } = triangulate([outline, ...holes]), s = 1 / TILE[m.s];
    const faceAt = (z: number, dir: number) => {
      const base = this.buf.count;
      for (const [x, y] of pts) this.vert([x, y, z], [0, 0, dir], x * s, y * s, m);
      for (const [a, b, c] of tris) {
        const ccw = (pts[b][0] - pts[a][0]) * (pts[c][1] - pts[a][1]) - (pts[b][1] - pts[a][1]) * (pts[c][0] - pts[a][0]) > 0;
        if (ccw === dir > 0) this.tri(base + a, base + b, base + c); else this.tri(base + a, base + c, base + b);
      }
    };
    faceAt(z1, 1);
    if (back) faceAt(z0, -1);
    if (z1 - z0 < 1e-4) return;
    [outline, ...holes].forEach((r0, i) => {
      const r = (area(r0) > 0) === (i === 0) ? r0 : [...r0].reverse();
      if (this.mid && m.s !== 'glass' && this.curvedSides(m, r, z0, z1)) return;
      for (let k = 0; k < r.length; k++) {
        const p = r[k], q = r[(k + 1) % r.length];
        this.quad(m, [p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]);
      }
    });
  }

  private bend(m: Mat, p: P2, q: P2, np: P2, nq: P2, z0: number, z1: number, u: number) {
    const s = 1 / TILE[m.s], x = this.xf, v = u + Math.hypot(q[0] - p[0], q[1] - p[1]);
    const at = (c: P2, n: P2, z: number, w: number) => {
      const l = Math.hypot(x[0] * n[0] + x[1] * n[1], x[4] * n[0] + x[5] * n[1], x[8] * n[0] + x[9] * n[1]) || 1;
      const ny = (x[4] * n[0] + x[5] * n[1]) / l;
      const ease = (e: number, d: number) => Math.min(1, Math.max(0, (e - d) / 0.4 + 0.5));
      let k = (1 - 0.2 * ease(-0.5, ny)) / (ny < -0.5 ? 0.8 : 1);
      if (this.ao) {
        const wy = x[4] * c[0] + x[5] * c[1] + x[6] * z + x[7], g = this.ao * Math.max(0, 1 - Math.max(wy - this.sink, 0) / 3);
        k *= (1 - g * ease(0.7, Math.abs(ny))) / (Math.abs(ny) < 0.7 ? 1 - g : 1);
      }
      return this.vert([c[0], c[1], z], [n[0], n[1], 0], z * s, w * s, m, k);
    };
    const a = at(p, np, z0, u), b = at(q, nq, z0, v), c = at(q, nq, z1, v), d = at(p, np, z1, u);
    this.tri(a, b, c); this.tri(a, c, d);
  }
  private curvedSides(m: Mat, r: P2[], z0: number, z1: number) {
    const N = r.length, len: number[] = [], nrm: P2[] = [];
    for (let i = 0; i < N; i++) {
      const p = r[i], q = r[(i + 1) % N], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy);
      len.push(l); nrm.push(l > 1e-6 ? [dy / l, -dx / l] : [0, 0]);
    }
    const turn = nrm.map((b, i) => {
      const j = (i + N - 1) % N, a = nrm[j], c = a[0] * b[0] + a[1] * b[1];
      return c > 0.8 && c < 0.9999 && Math.max(len[i], len[j]) < 3 * Math.min(len[i], len[j]) ? Math.sign(a[0] * b[1] - a[1] * b[0]) : 0;
    });
    const round = turn.map((t, i) => t !== 0 && (turn[(i + N - 1) % N] === t || turn[(i + 1) % N] === t));
    if (!round.includes(true)) return false;
    const joint = (i: number): P2 => { const a = nrm[(i + N - 1) % N], b = nrm[i], l = Math.hypot(a[0] + b[0], a[1] + b[1]); return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
    let u = 0;
    for (let i = 0; i < N; i++) {
      const j = (i + 1) % N, p = r[i], q = r[j];
      if (round[i] || round[j]) this.bend(m, p, q, round[i] ? joint(i) : nrm[i], round[j] ? joint(j) : nrm[i], z0, z1, u);
      else this.quad(m, [p[0], p[1], z0], [q[0], q[1], z0], [q[0], q[1], z1], [p[0], p[1], z1]);
      u += len[i];
    }
    return true;
  }

   
  hip(m: Mat, x0: number, z0: number, x1: number, z1: number, y: number, h: number, over = 0.4, inset?: number) {
    x0 -= over; z0 -= over; x1 += over; z1 += over;
    const w = x1 - x0, d = z1 - z0, i = inset ?? Math.min(w, d) / 2;
    const ix = Math.min(i, w / 2), iz = Math.min(i, d / 2), Y = y + h;
    const A: V3 = [x0, y, z1], B: V3 = [x1, y, z1], C: V3 = [x1, y, z0], D: V3 = [x0, y, z0];
    const a: V3 = [x0 + ix, Y, z1 - iz], b: V3 = [x1 - ix, Y, z1 - iz], c: V3 = [x1 - ix, Y, z0 + iz], e: V3 = [x0 + ix, Y, z0 + iz];
    this.quad(m, A, B, b, a); this.quad(m, B, C, c, b); this.quad(m, C, D, e, c); this.quad(m, D, A, a, e);
    if (w - 2 * ix > 0.01 && d - 2 * iz > 0.01) this.quad(m, a, b, c, e);
    if (over > 0 && this.mid) this.quad(tint(M.trim, 0.8), D, C, B, A);
  }
  gable(m: Mat, x0: number, z0: number, x1: number, z1: number, y: number, h: number, axis: 'x' | 'z' = x1 - x0 > z1 - z0 ? 'x' : 'z', end: Mat = m, over = 0.3) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = (axis === 'x' ? x1 - x0 : z1 - z0) / 2, W = (axis === 'x' ? z1 - z0 : x1 - x0) / 2;
    this.at(cx, y, cz, axis === 'x' ? 0 : Math.PI / 2, () => {
      const yo = (-over * h) / W, l = L + over, w = W + over;
      this.quad(m, [-l, yo, w], [l, yo, w], [l, h, 0], [-l, h, 0]);
      this.quad(m, [l, yo, -w], [-l, yo, -w], [-l, h, 0], [l, h, 0]);
      if (over > 0 && this.mid) {
        const u = tint(end, 0.7);
        this.quad(u, [-l, h - 0.05, 0], [l, h - 0.05, 0], [l, yo - 0.05, w], [-l, yo - 0.05, w]);
        this.quad(u, [l, h - 0.05, 0], [-l, h - 0.05, 0], [-l, yo - 0.05, -w], [l, yo - 0.05, -w]);
      }
      this.poly(end, [[L, 0, W], [L, 0, -W], [L, h, 0]]);
      this.poly(end, [[-L, 0, -W], [-L, 0, W], [-L, h, 0]]);
    });
  }
  vault(m: Mat, x0: number, z0: number, x1: number, z1: number, y: number, h: number, axis: 'x' | 'z' = 'x', end: Mat | null = m) {
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, L = (axis === 'x' ? x1 - x0 : z1 - z0) / 2, W = (axis === 'x' ? z1 - z0 : x1 - x0) / 2;
    const n = this.pick(16, 10, 6);
    this.at(cx, y, cz, axis === 'x' ? 0 : Math.PI / 2, () => {
      const arc: P2[] = Array.from({ length: n + 1 }, (_, i) => { const a = (Math.PI * i) / n; return [Math.cos(a) * W, Math.sin(a) * h]; });
      this.grid(m, [arc.map(([z, yy]): V3 => [L, yy, z]), arc.map(([z, yy]): V3 => [-L, yy, z])]);
      if (end) { this.polyTo(end, arc.map(([z, yy]): V3 => [L, yy, z]), [1, 0, 0]); this.polyTo(end, arc.map(([z, yy]): V3 => [-L, yy, z]), [-1, 0, 0]); }
    });
  }

   
  archPts(cx: number, y: number, w: number, h: number, rise = w / 2): P2[] {
    const n = this.pick(10, 6, 4), r = w / 2, ys = y + h - rise, pts: P2[] = [[cx - r, y], [cx + r, y]];
    for (let i = 0; i <= n; i++) { const a = (Math.PI * i) / n; pts.push([cx + Math.cos(a) * r, ys + Math.sin(a) * rise]); }
    return pts;
  }
  archPanel(m: Mat, cx: number, y: number, w: number, h: number, z = 0.02, rise = w / 2) { this.poly(m, this.archPts(cx, y, w, h, rise).map(([a, b]): V3 => [a, b, z])); }
  archRing(m: Mat, cx: number, ys: number, r: number, t: number, d: number, rise = r) {
    const n = this.pick(10, 6, 4);
    let outer = 0, inner = 0;
    for (let i = 0; i < n; i++) {
      const p = (k: number, o: number, z: number): V3 => { const a = (Math.PI * k) / n; return [cx + Math.cos(a) * (r + o), ys + Math.sin(a) * (rise + o), z]; };
      this.quad(m, p(i, 0, d), p(i, t, d), p(i + 1, t, d), p(i + 1, 0, d));
      if (this.mid && m.s !== 'glass' && r > 0 && rise > 0 && d > 1e-4) {
        const c = (k: number, o: number): P2 => { const v = p(k, o, 0); return [v[0], v[1]]; };
        const out = (k: number, o: number, f: number): P2 => { const a = (Math.PI * k) / n, x = Math.cos(a) / (r + o), y = Math.sin(a) / (rise + o), l = Math.hypot(x, y) * f; return [x / l, y / l]; };
        this.bend(m, c(i, t), c(i + 1, t), out(i, t, 1), out(i + 1, t, 1), 0, d, outer);
        this.bend(m, c(i + 1, 0), c(i, 0), out(i + 1, 0, -1), out(i, 0, -1), 0, d, inner);
        outer += dist(p(i, t, 0), p(i + 1, t, 0)); inner += dist(p(i, 0, 0), p(i + 1, 0, 0));
        continue;
      }
      if (this.mid) { this.quad(m, p(i, t, 0), p(i + 1, t, 0), p(i + 1, t, d), p(i, t, d)); this.quad(m, p(i, 0, d), p(i + 1, 0, d), p(i + 1, 0, 0), p(i, 0, 0)); }
    }
  }
  arcade(m: Mat, x0: number, x1: number, y0: number, y1: number, holes: [number, number, number][], d: number, rise?: number) {
    const hs = [...holes].sort((a, b) => a[0] - b[0]);
    let x = x0;
    const n = this.pick(10, 6, 4);
    for (const [cx, w, h] of hs) {
      const r = w / 2, rs = rise ?? r, ys = y0 + h - rs;
      if (cx - r > x + 0.01) this.box(m, x, y0, 0, cx - r, y1, d, 'b');
      const o: P2[] = [];
      for (let i = 0; i <= n; i++) { const a = Math.PI - (Math.PI * i) / n; o.push([cx + Math.cos(a) * r, ys + Math.sin(a) * rs]); }
      o.push([cx + r, y1], [cx - r, y1]);
      this.extrude(m, o, 0, d, [], true);
      x = cx + r;
    }
    if (x1 > x + 0.01) this.box(m, x, y0, 0, x1, y1, d, 'b');
  }

  glassFor(o: WinOpts): Mat {
    const g = o.glass ?? M.glass, lit = this.rnd() < (o.lit ?? 0.35);
    const v = 0.85 + this.rnd() * 0.3;
    return drawn({ ...g, c: shade(g.c, v), glow: lit ? 0.5 + this.rnd() * 0.7 : 0 }, o.lit ?? 0.35);
  }
  win(cx: number, y: number, o: WinOpts = {}) {
    const w = o.w ?? 1.3, h = o.h ?? 2.1, x0 = cx - w / 2, x1 = cx + w / 2, y1 = y + h;
    const g = this.glassFor(o), fr = o.frame ?? M.frame, tr = o.trim === undefined ? M.trim : o.trim, arch = o.head === 'arch';
    if (arch) {
      if (tr) this.archPanel(tr, cx, y - 0.12, w + 0.36, h + 0.3, 0.03);
      this.archPanel(g, cx, y, w, h, 0.06);
    } else this.panel(g, x0, y, x1, y1, 0.04);
    if (this.lo) return;
    const cols = o.cols ?? 2, rows = o.rows ?? 2, top = arch ? y1 - w / 2 : y1, t = 0.045;
    if (this.hi) {
      const f = 0.08;
      this.box(fr, x0, y, 0.02, x0 + f, top, 0.1, 'nbtw'); this.box(fr, x1 - f, y, 0.02, x1, top, 0.1, 'nbte');
      this.box(fr, x0, y, 0.02, x1, y + f, 0.1, 'nbew');
      if (!arch) this.box(fr, x0, y1 - f, 0.02, x1, y1, 0.1, 'ntew');
      for (let i = 1; i < cols; i++) { const x = x0 + (w * i) / cols; this.panel(fr, x - t, y, x + t, arch && i * 2 === cols ? y1 : top, 0.08); }
      for (let i = 1; i < rows; i++) { const yy = y + ((top - y) * i) / rows; this.panel(fr, x0, yy - t, x1, yy + t, 0.085); }
      if (arch) this.panel(fr, x0, top - t, x1, top + t, 0.085);
    } else if (cols > 1) this.panel(fr, cx - 0.06, y, cx + 0.06, top, 0.08);
    if (!tr) return;
    if (o.sill !== false) this.relief(tr, x0 - 0.12, y - 0.16, x1 + 0.12, y, 0.18);
    if (o.head === 'key' || o.head === 'flat') {
      this.relief(tr, x0 - 0.12, y1, x1 + 0.12, y1 + 0.28, 0.12);
      if (o.head === 'key' && this.hi) this.relief(tr, cx - 0.14, y1 - 0.02, cx + 0.14, y1 + 0.4, 0.16);
    }
  }

  facade(e: Edge, y0: number, y1: number, o: FacadeOpts = {}): number[] {
    const margin = o.margin ?? 1.2, span = e.len - 2 * margin, bay = o.bay ?? 3.6;
    if (span < (o.w ?? 1.3)) return [];
    const n = Math.max(1, Math.round(span / bay)), bw = span / n;
    let floors = o.floors;
    if (!floors) { const k = Math.max(1, Math.round((y1 - y0) / (o.storey ?? 4))); floors = Array.from({ length: k + 1 }, (_, i) => y0 + ((y1 - y0) * i) / k); }
    const us = Array.from({ length: n }, (_, i) => margin + bw * (i + 0.5));
    this.on(e, () => {
      const F = floors!;
      if (this.lo && !o.skip) {
        const g = o.glass ?? M.glass, rows = F.length - 1;
        const fm: Mat = { s: 'facade', c: shade(g.c, 1.05), r: 0.3, m: 0.3, glow: (o.lit ?? 0.35) * 1.6 };
        this.panel(fm, margin, F[0], e.len - margin, F[F.length - 1], 0.08, [[0, 0], [n, 0], [n, rows], [0, rows]]);
        return;
      }
      for (let f = 0; f < F.length - 1; f++) {
        const sh = F[f + 1] - F[f], h = o.h ?? Math.min(2.4, sh * 0.58), sill = o.sillH ?? (sh - h) * 0.45;
        for (const u of us) {
          if (F[f] < 3 && !e.clear(u, (o.w ?? 1.3) * (o.group ?? 1), 1.8)) continue;
          if (o.skip?.(u, f)) continue;
          const gN = o.group ?? 1, w = o.w ?? 1.3;
          for (let g = 0; g < gN; g++) this.win(u + (g - (gN - 1) / 2) * (w + 0.25), F[f] + sill, { ...o, w, h });
        }
        if (o.band && f > 0) this.relief(o.band, 0, F[f] - 0.15, e.len, F[f] + 0.15, 0.12);
      }
      if (o.pier) {
        const pw = (o.pierW ?? 0.6) / 2;
        for (let i = 0; i <= n; i++) { const u = margin + bw * i; if (e.clear(u, pw * 2, 1.4)) this.relief(o.pier, u - pw, F[0], u + pw, F[F.length - 1], 0.15); }
      }
    });
    return us;
  }
  clearPane(pts: V3[], glass: Mat = M.glass, opacity = 0.22) {
    if (this.lo) { this.poly(glass, pts); return; }
    const W = pts.map((p) => this.world(p)), c = rgb(glass.c);
    const cr = cross(sub(W[1], W[0]), sub(W[2], W[0])), n = norm(this.flip ? [-cr[0], -cr[1], -cr[2]] : cr);
    for (let i = 1; i + 1 < W.length; i++) for (const p of this.flip ? [W[0], W[i + 1], W[i]] : [W[0], W[i], W[i + 1]]) {
      this.clear.pos.push(...p); this.clear.nor.push(...n); this.clear.col.push(c[0], c[1], c[2], opacity);
    }
  }

  glassRoom(ring: XZ[], y0: number, y1: number, o: CurtainOpts & { open?: (e: Edge) => boolean; wall?: Mat; lining?: Mat; floor?: Mat; sill?: number } = {}) {
    const wall = o.wall ?? M.concrete, opts = { frame: M.darkFrame, d: 0, ...o, clear: o.clear ?? true };
    const lining: Mat = { glow: roomLight(o.lit ?? 0.5), ...(o.lining ?? mat('plain', 0xcfcac0)) }, sill = y0 + (o.sill ?? 0);
    for (const e of edgesOf(ring)) {
      const back = new Edge(e.b, e.a), glazed = o.open?.(e) ?? true;
      if (this.lo) this.wall(wall, e, y0, y1);
      else if (!glazed) { this.wall(wall, e, y0, y1, 0.04); this.wall(lining, back, y0, y1); }
      else if (sill > y0) { this.wall(wall, e, y0, sill); this.wall(lining, back, y0, sill); }
      if (glazed) this.curtain(e, sill, y1, opts);
    }
    if (this.mid) { this.cap(o.floor ?? mat('concrete', 0x8a8782), ring, y0); this.cap(lining, ring, y1, true); }
  }

  curtain(e: Edge, y0: number, y1: number, o: CurtainOpts = {}) {
    const u0 = o.u0 ?? 0, u1 = o.u1 ?? e.len, w = u1 - u0, h = y1 - y0;
    if (w <= 0.1 || h <= 0.1) return;
    const n = Math.max(1, Math.round(w / (o.bay ?? 1.6))), r = Math.max(1, Math.round(h / (o.row ?? 3.8))), d = o.d ?? 0.06;
    const g = o.glass ?? M.glass;
    this.on(e, () => {
      if (o.clear && this.mid) {
        const fr = o.frame ?? M.darkFrame, nn = this.hi ? n : Math.max(1, Math.ceil(n / 2));
        this.clearPane([[u0, y0, d], [u1, y0, d], [u1, y1, d], [u0, y1, d]], g, typeof o.clear === 'number' ? Math.min(0.9, Math.max(0.05, 1 - o.clear)) : 0.22);
        for (let i = 0; i <= nn; i++) { const u = u0 + (w * i) / nn; this.box(fr, u - 0.05, y0, d - 0.06, u + 0.05, y1, d + 0.1, 'tb'); }
        for (let i = 0; i <= r; i++) { const y = y0 + (h * i) / r; this.box(fr, u0, y - 0.05, d - 0.05, u1, y + 0.05, d + 0.08, 'ew'); }
        return;
      }
      const cm: Mat = { s: 'curtain', c: g.c, glow: curtainLight(o.lit ?? 0.5) };
      const [su, sv] = curtainShift(...this.world([u0, y0, 0]), this.seed);
      this.panel(cm, u0, y0, u1, y1, d, [[su, sv], [su + n, sv], [su + n, sv + r], [su, sv + r]]);
      if (this.hi && o.frame) {
        for (let i = 0; i <= n; i++) { const u = u0 + (w * i) / n; this.relief(o.frame, u - 0.05, y0, u + 0.05, y1, 0.12, d); }
        for (let i = 0; i <= r; i++) { const y = y0 + (h * i) / r; this.relief(o.frame, u0, y - 0.05, u1, y + 0.05, 0.1, d); }
      }
    });
  }

  column(m: Mat, x: number, y: number, z: number, r: number, h: number, order: 'doric' | 'ionic' | 'plain' = 'doric') {
    if (order === 'plain' || this.lo) return this.cyl(m, x, y, z, r, h, 12, r * 0.9);
    this.cbox(m, x, y, z, r * 2.6, r * 0.5, r * 2.6);
    this.lathe(m, x, y, z, [[r * 1.25, r * 0.5], [r * 1.2, r * 0.8], [r, r], [r * 0.97, h * 0.4], [r * 0.85, h - r * 1.1], [r * 1.05, h - r * 0.9], [r * 1.3, h - r * 0.4]], 16);
    this.cbox(m, x, y + h - r * 0.4, z, r * 2.8, r * 0.4, r * 2.8, '');
    if (order === 'ionic' && this.hi) for (const s of [-1, 1]) this.tube(m, [[x + s * r * 1.2, y + h - r * 0.75, z - r * 1.2], [x + s * r * 1.2, y + h - r * 0.75, z + r * 1.2]], r * 0.38, 8);
  }
  terrain(x: number, z: number) { const p = this.world([x, 0, z]); return (this.groundAt(p[0], p[2]) - p[1]) / (this.xf[5] || 1); }
  steps(m: Mat, cx: number, w: number, y: number, d0 = 0, run = 0.34, foot?: number | 'ground') {
    const x0 = cx - w / 2, x1 = cx + w / 2, drape = foot === 'ground' || (foot === undefined && this.drape);
    let yb = typeof foot === 'number' ? foot : 0;
    if (foot === undefined && !drape) {
      if (y <= 0.02) return d0;
      const o = this.world([cx, 0, d0 + (y / 0.16) * run]), g = this.groundAt(o[0], o[2]) - o[1];
      if (Math.abs(o[1]) < 0.05 && g < -0.05) yb = Math.max(g, -3);
    }
    if (drape) for (let pass = 0; pass < 2; pass++) {
      const z = d0 + (Math.max(0, y - yb) / 0.16) * run, n = Math.max(2, Math.ceil(w / 4));
      yb = Infinity;
      for (let i = 0; i <= n; i++) yb = Math.min(yb, this.terrain(x0 + (w * i) / n, z));
      yb = Math.max(yb, -4);
    }
    const rise = y - yb, base = yb - 0.6;
    if (rise <= 0.02) return d0;
    const n = Math.max(1, Math.round(rise / 0.16)), end = d0 + n * run;
    if (d0 > 0) { this.box(m, x0, base, 0, x1, y, d0, 'bn'); this.solid(x0, base, 0, x1, y, d0); }
    if (this.lo) this.quad(m, [x0, yb, end], [x1, yb, end], [x1, y, d0], [x0, y, d0]);
    else for (let i = 0; i < n; i++) this.box(m, x0, base, d0 + i * run, x1, yb + (rise * (n - i)) / n, d0 + (i + 1) * run, 'bn');
    this.ramp(x0, x1, d0, end, y, yb);
    return end;
  }
  balustrade(m: Mat, x0: number, x1: number, y: number, z = 0, h = 1) {
    this.box(m, x0, y + h - 0.15, z - 0.18, x1, y + h, z + 0.18, '');
    this.box(m, x0, y, z - 0.16, x1, y + 0.15, z + 0.16);
    if (!this.hi) return this.box(tint(m, 0.8), x0, y + 0.15, z - 0.08, x1, y + h - 0.15, z + 0.08, 'bt');
    for (let x = x0 + 0.2; x < x1 - 0.1; x += 0.36) this.box(m, x - 0.08, y + 0.15, z - 0.08, x + 0.08, y + h - 0.15, z + 0.08, 'bt');
  }
  rail(m: Mat, a: V3, b: V3, h = 1) {
    if (this.lo) return;
    const up = (p: V3, k: number): V3 => [p[0], p[1] + k, p[2]];
    this.beam(m, up(a, h), up(b, h), 0.06);
    if (this.hi) this.beam(m, up(a, h / 2), up(b, h / 2), 0.03);
    const n = Math.max(1, Math.round(dist(a, b) / 2));
    for (let i = 0; i <= n; i++) { const p = lerp(a, b, i / n); this.beam(m, p, up(p, h), 0.05); }
  }
  dormer(wallM: Mat, roof: Mat, cx: number, y: number, w = 1.6, h = 1.8, depth = 3) {
    if (this.lo) return;
    this.box(wallM, cx - w / 2, y - 0.5, -depth, cx + w / 2, y + h, 0, 'bn');
    this.gable(roof, cx - w / 2, -depth, cx + w / 2, 0, y + h, w * 0.45, 'z', wallM, 0.12);
    this.win(cx, y + 0.15, { w: w * 0.62, h: h * 0.8, trim: null, cols: 2, rows: 3 });
  }
  hvac(x: number, y: number, z: number, w = 3, d = 2, h = 1.6) {
    if (this.lo) return;
    this.cbox(mat('metal', 0x9c9e9c), x, y, z, w, h, d);
    if (this.hi) this.cyl(M.iron, x, y + h, z, Math.min(w, d) * 0.35, 0.08, 10);
  }
  light(p: V3, c = 0xffc98a, i = 1, r = 14) { this.lamps.push({ p: this.world(p), c, i, r }); }
  lantern(x: number, y: number, z = 0.3) {
    if (this.lo) return;
    this.cbox(M.iron, x, y - 0.25, z, 0.22, 0.06, 0.22, '');
    this.cbox(M.lamp, x, y - 0.19, z, 0.18, 0.36, 0.18, 'bt');
    this.cbox(M.iron, x, y + 0.17, z, 0.26, 0.08, 0.26, '');
    this.box(M.iron, x - 0.03, y - 0.03, 0, x + 0.03, y + 0.03, z);
  }

  sign(spec: SignSpec | string, cx: number, cy: number, w: number, h: number, z = 0.05) {
    if (this.lo) return;
    const s = typeof spec === 'string' ? { text: spec } : spec;
    this.signs.push({ spec: s, aspect: w / h, p: ([[cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z], [cx - w / 2, cy + h / 2, z]] as V3[]).map((p) => this.world(p)) });
  }

  door(d: Door, o: DoorOpts = {}) {
    d.done = true;
    const w = o.w ?? (d.main ? 2.6 : 1.9), h = o.h ?? (d.main ? 3 : 2.5), tr = o.trim ?? M.trim, leaf = o.leaf ?? M.darkFrame;
    const u = Math.min(Math.max(d.u, Math.min(w / 2 + 0.3, d.edge.len / 2)), Math.max(d.edge.len - w / 2 - 0.3, d.edge.len / 2));
    let y = o.y ?? 0;
    if (o.y === undefined) {
      const [gx, gz] = d.edge.at(u, 1.5), w3 = this.world([gx, 0, gz]), g = this.groundAt(w3[0], w3[2]) - w3[1];
      if (g > (this.drape ? 0.1 : 0.25) || (this.drape && g < -0.1)) y = Math.max(-4, Math.min(6, g));
    }
    if (this.lo) { if (o.steps) this.on(d.edge, () => this.steps(M.concrete, u, w + 1.6, y, 1.2)); return; }
    this.on(d.edge, () => {
      const x0 = u - w / 2, x1 = u + w / 2, g: Mat = { ...M.glass, glow: 1.2 };
      if (o.arch) { this.archPanel(tr, u, y, w + 0.7, h + 0.35, 0.05); this.archPanel(g, u, y, w, h, 0.08); }
      else this.panel(g, x0, y, x1, y + h, 0.07);
      const top = o.arch ? y + h - w / 2 : y + h;
      this.relief(tr, x0 - 0.35, y, x0, top, 0.25); this.relief(tr, x1, y, x1 + 0.35, top, 0.25);
      if (o.arch) this.archRing(tr, u, top, w / 2, 0.35, 0.25); else this.relief(tr, x0 - 0.5, y + h, x1 + 0.5, y + h + 0.4, 0.32);
      if (this.hi) {
        const n = o.double === false ? 1 : 2, lw = w / n, lh = Math.min(2.3, top - y);
        for (let i = 0; i < n; i++) {
          const a = x0 + i * lw, b = a + lw;
          this.relief(leaf, a, y, a + 0.12, y + lh, 0.12); this.relief(leaf, b - 0.12, y, b, y + lh, 0.12);
          this.relief(leaf, a, y, b, y + 0.3, 0.12); this.relief(leaf, a, y + lh - 0.12, b, y + lh, 0.12);
          this.relief(M.steel, a + 0.15, y + 1, b - 0.15, y + 1.06, 0.18);
        }
        if (top - y > lh + 0.1) this.relief(leaf, x0, y + lh, x1, y + lh + 0.1, 0.12);
      }
      if (o.canopy) this.box(tr, x0 - 0.8, y + h + 0.4, 0, x1 + 0.8, y + h + 0.65, 1.8, 'n');
      if (o.steps) this.steps(M.concrete, u, w + 1.6, y, 1.2);
      if (o.lamps ?? d.main) { this.lantern(x0 - 0.8, y + 2.6); this.lantern(x1 + 0.8, y + 2.6); this.light([u, y + 3, 1.5]); }
    });
  }

   
  solid(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    this.solidPrism(rect(Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)), y0, y1);
  }
  solidPrism(poly: Polygon | XZ[], y0: number, y1: number) {
    const P = asPoly(poly), { pos, idx } = this.col;
    if (y0 <= -2.9) y0 -= this.sink;
    for (const r of P) {
      const base = pos.length / 3;
      for (const [x, z] of r) pos.push(...this.world([x, y0, z]), ...this.world([x, y1, z]));
      for (let i = 0; i < r.length; i++) { const a = base + i * 2, b = base + ((i + 1) % r.length) * 2; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    }
    const { pts, tris } = triangulate(P), base = pos.length / 3;
    for (const [x, z] of pts) pos.push(...this.world([x, y1, z]));
    for (const t of tris) idx.push(base + t[0], base + t[1], base + t[2]);
  }
  ramp(x0: number, x1: number, za: number, zb: number, ya: number, yb: number) {
    this.solidQuad([x0, ya, za], [x1, ya, za], [x1, yb, zb], [x0, yb, zb]);
    if (Math.abs(ya - yb) < 0.05 || Math.abs(za - zb) < 0.05) return;
    if (ya < yb) [za, zb, ya, yb] = [zb, za, yb, ya];
    this.feet.push([this.world([x0, yb, zb]), this.world([x1, yb, zb]), this.world([x0, ya, za])]);
  }
  seatRamps() {
    const { pos, idx } = this.col, count = idx.length;
    const held = (x: number, y: number, z: number) => {
      for (let t = 0; t < count; t += 3) {
        const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
        const ux = pos[b] - pos[a], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vz = pos[c + 2] - pos[a + 2], d = ux * vz - uz * vx;
        if (Math.abs(d) < 1e-6) continue;
        const px = x - pos[a], pz = z - pos[a + 2], s = (px * vz - pz * vx) / d, r = (ux * pz - uz * px) / d;
        if (s < 0 || r < 0 || s + r > 1) continue;
        const h = pos[a + 1] + s * (pos[b + 1] - pos[a + 1]) + r * (pos[c + 1] - pos[a + 1]);
        if (h > y - 0.25 && h < y + 1.8) return true;
      }
      return false;
    };
    for (const [a, b, top] of this.feet) {
      const L = Math.hypot(a[0] - top[0], a[2] - top[2]), W = Math.hypot(b[0] - a[0], b[2] - a[2]);
      if (L < 0.05 || W < 0.05) continue;
      const dx = (a[0] - top[0]) / L, dz = (a[2] - top[2]) / L, slope = Math.max(0.3, Math.min(0.6, (top[1] - a[1]) / L));
      const n = Math.ceil(W / 2), y = a[1];
      for (let i = 0; i < n; i++) {
        const p = lerp(a, b, i / n), q = lerp(a, b, (i + 1) / n), c = lerp(p, q, 0.5);
        const gap = y - Math.min(this.groundAt(p[0], p[2]), this.groundAt(q[0], q[2]), this.groundAt(c[0], c[2]));
        if (gap <= 0.02 || gap > 1.5 || held(c[0] + dx * 0.2, y, c[2] + dz * 0.2)) continue;
        let t = (gap + 0.15) / slope;
        t = (Math.max(gap, Math.min(2, y - this.groundAt(c[0] + dx * t, c[2] + dz * t))) + 0.15) / slope;
        const e = (o: V3): V3 => [o[0] + dx * t, y - t * slope, o[2] + dz * t], base = pos.length / 3;
        pos.push(...p, ...q, ...e(q), ...e(p));
        idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    }
    this.feet = [];
  }
  solidQuad(a: V3, b: V3, c: V3, d: V3) {
    const base = this.col.pos.length / 3;
    for (const p of [a, b, c, d]) this.col.pos.push(...this.world(p));
    this.col.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

const asPoly = (p: Polygon | XZ[]): Polygon => (typeof p[0][0] === 'number' ? [p as XZ[]] : (p as Polygon));
const det = (m: Xf) => m[0] * (m[5] * m[10] - m[6] * m[9]) - m[1] * (m[4] * m[10] - m[6] * m[8]) + m[2] * (m[4] * m[9] - m[5] * m[8]);
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const norm = (a: V3): V3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
export const lerp = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
