import * as THREE from 'three/webgpu';
import { linear, type RGB } from './util.ts';

const lin = new Map<string, RGB>();
export const col = (hex: string): RGB => { let c = lin.get(hex); if (!c) lin.set(hex, (c = linear(hex))); return c; };

export class Soup {
  pos: number[] = []; nrm: number[] = []; uv: number[] = []; idx: number[] = [];
  extra = new Map<string, { size: number; data: number[] }>();
  ranges: { owner: number; start: number; count: number }[] = [];
  constructor(attrs: Record<string, number>) { for (const [k, size] of Object.entries(attrs)) this.extra.set(k, { size, data: [] }); }
  get count() { return this.pos.length / 3; }
  mark(owner: number, start: number) { if (this.idx.length > start) this.ranges.push({ owner, start, count: this.idx.length - start }); }
  build(): THREE.BufferGeometry | null {
    if (!this.idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    for (const [k, a] of this.extra) g.setAttribute(k, new THREE.Float32BufferAttribute(a.data, a.size));
    g.setIndex(this.idx);
    g.computeBoundingSphere(); g.computeBoundingBox();
    g.userData.ranges = this.ranges;
    return g;
  }
}

export function hideRange(g: THREE.BufferGeometry, owner: number, hidden: boolean) {
  const ranges = (g.userData.ranges as Soup['ranges'] | undefined)?.filter((r) => r.owner === owner);
  if (!ranges?.length || !g.index) return;
  const arr = g.index.array as Uint16Array | Uint32Array;
  const orig = (g.userData.saved ??= arr.slice()) as typeof arr;
  for (const r of ranges) for (let i = r.start; i < r.start + r.count; i++) arr[i] = hidden ? orig[r.start] : orig[i];
  g.index.needsUpdate = true;
}

export function savedOf(g: THREE.BufferGeometry, owner: number): Uint32Array | null {
  const ranges = (g.userData.ranges as Soup['ranges'] | undefined)?.filter((r) => r.owner === owner), orig = g.userData.saved as Uint16Array | Uint32Array | undefined;
  if (!ranges?.length || !orig) return null;
  const out = new Uint32Array(ranges.reduce((n, r) => n + r.count, 0));
  let at = 0;
  for (const r of ranges) { out.set(orig.subarray(r.start, r.start + r.count), at); at += r.count; }
  return out;
}

export class Frame {
  ox = 0; oy = 0; oz = 0; tx = 1; tz = 0; nx = 0; nz = 1;
  set(ox: number, oy: number, oz: number, tx: number, tz: number, nx: number, nz: number) { Object.assign(this, { ox, oy, oz, tx, tz, nx, nz }); return this; }
  sub(u: number, v: number, d: number, a = 0) {
    const c = Math.cos(a), s = Math.sin(a);
    const tx = this.tx * c + this.nx * s, tz = this.tz * c + this.nz * s;
    return new Frame().set(this.x(u, d), this.oy + v, this.z(u, d), tx, tz, -tz, tx);
  }
  x(u: number, d: number) { return this.ox + this.tx * u + this.nx * d; }
  z(u: number, d: number) { return this.oz + this.tz * u + this.nz * d; }
}

export type P3 = [number, number, number];

export const SURF = { plain: 0, wood: 1, fabric: 2, stone: 3, metal: 4, leaf: 5, brick: 6, tile: 7, slats: 8, panel: 9 } as const;

export interface Paint { c: RGB | string; rough?: number; metal?: number; surf?: number; glow?: number; day?: number }
type Emit = (u: number, v: number) => void;

export class Builder {
  f = new Frame();
  slot = 0;
  readonly solid = new Soup({ color: 3, surf: 4, glow: 3 });

  vert(s: Soup, p: P3, n: P3, u: number, v: number): number {
    const f = this.f, i = s.count;
    s.pos.push(f.ox + f.tx * p[0] + f.nx * p[2], f.oy + p[1], f.oz + f.tz * p[0] + f.nz * p[2]);
    s.nrm.push(f.tx * n[0] + f.nx * n[2], n[1], f.tz * n[0] + f.nz * n[2]);
    s.uv.push(u, v);
    return i;
  }

  quad(s: Soup, a: P3, b: P3, c: P3, d: P3, uv: number[], emit: Emit, n?: P3) {
    const nn = n ?? normalOf(a, b, c);
    const i = this.vert(s, a, nn, uv[0], uv[1]); emit(0, 0);
    this.vert(s, b, nn, uv[2], uv[1]); emit(1, 0);
    this.vert(s, c, nn, uv[2], uv[3]); emit(1, 1);
    this.vert(s, d, nn, uv[0], uv[3]); emit(0, 1);
    s.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }

  private start = -1;
  begin(f: Frame) { this.f = f; this.start = this.solid.idx.length; }
  end(owner: number) { this.solid.mark(owner, this.start); }

  paint(p: Paint): Emit {
    const c = typeof p.c === 'string' ? col(p.c) : p.c;
    const C = this.solid.extra.get('color')!.data, S = this.solid.extra.get('surf')!.data, G = this.solid.extra.get('glow')!.data;
    const r = p.rough ?? 0.7, m = p.metal ?? 0, su = p.surf ?? 0, gl = p.glow ?? 0, dy = p.day ?? 0, slot = this.slot;
    return () => { C.push(c[0], c[1], c[2]); S.push(r, m, su, this.ao); G.push(gl, dy, slot); };
  }
  ao = 1;

  face(p: Paint, a: P3, b: P3, c: P3, d: P3) {
    const w = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), h = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
    this.quad(this.solid, a, b, c, d, [a[0] + a[2], a[1], a[0] + a[2] + w, a[1] + h], this.paint(p));
  }
  tri(p: Paint, a: P3, b: P3, c: P3) {
    const n = normalOf(a, b, c), e = this.paint(p), i = this.solid.count;
    for (const q of [a, b, c]) { this.vert(this.solid, q, n, q[0] + q[2], q[1]); e(0, 0); }
    this.solid.idx.push(i, i + 1, i + 2);
  }

  box(p: Paint, u0: number, v0: number, d0: number, u1: number, v1: number, d1: number, skip = 'b') {
    const e = this.paint(p), s = this.solid;
    if (!skip.includes('f')) this.quad(s, [u0, v0, d1], [u1, v0, d1], [u1, v1, d1], [u0, v1, d1], [u0, v0, u1, v1], e, [0, 0, 1]);
    if (!skip.includes('b')) this.quad(s, [u1, v0, d0], [u0, v0, d0], [u0, v1, d0], [u1, v1, d0], [u0, v0, u1, v1], e, [0, 0, -1]);
    if (!skip.includes('l')) this.quad(s, [u0, v0, d0], [u0, v0, d1], [u0, v1, d1], [u0, v1, d0], [d0, v0, d1, v1], e, [-1, 0, 0]);
    if (!skip.includes('r')) this.quad(s, [u1, v0, d1], [u1, v0, d0], [u1, v1, d0], [u1, v1, d1], [d0, v0, d1, v1], e, [1, 0, 0]);
    if (!skip.includes('t')) this.quad(s, [u0, v1, d1], [u1, v1, d1], [u1, v1, d0], [u0, v1, d0], [u0, d0, u1, d1], e, [0, 1, 0]);
    if (!skip.includes('d')) this.quad(s, [u0, v0, d0], [u1, v0, d0], [u1, v0, d1], [u0, v0, d1], [u0, d0, u1, d1], e, [0, -1, 0]);
  }

  cyl(p: Paint, u: number, d: number, v0: number, v1: number, r0: number, r1 = r0, seg = 10, caps = true) {
    const e = this.paint(p), s = this.solid, i0 = s.count, k = (r0 - r1) / (v1 - v0 || 1), l = Math.hypot(1, k);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a), n: P3 = [cx / l, k / l, cz / l];
      this.vert(s, [u + cx * r0, v0, d + cz * r0], n, a * r0, v0); e(0, 0);
      this.vert(s, [u + cx * r1, v1, d + cz * r1], n, a * r0, v1); e(0, 1);
      if (i < seg) { const j = i0 + i * 2; s.idx.push(j, j + 1, j + 3, j, j + 3, j + 2); }
    }
    if (caps && r1 > 0.01) this.disc(p, [u, v1, d], [1, 0, 0], [0, 0, -1], r1, seg);
  }

  disc(p: Paint, o: P3, A: P3, B: P3, r: number, seg = 12) {
    const e = this.paint(p);
    fan(this, this.solid, o, A, B, r, seg, [0, 0, r * 2, r * 2], e);
  }

  prismU(p: Paint, u0: number, u1: number, outline: [number, number][], smooth = false) {
    const e = this.paint(p), s = this.solid, n = outline.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const a = outline[i], b = outline[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const o = area > 0 ? outline : [...outline].reverse();
    for (let i = 0; i < n; i++) {
      const a = o[i], b = o[(i + 1) % n];
      const A: P3 = [u0, a[1], a[0]], B: P3 = [u0, b[1], b[0]], C: P3 = [u1, b[1], b[0]], D: P3 = [u1, a[1], a[0]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const nn: P3 = [0, -(b[0] - a[0]) / (len || 1), (b[1] - a[1]) / (len || 1)];
      const g = normalOf(A, B, C);
      const flip = g[1] * nn[1] + g[2] * nn[2] < 0;
      const q = flip ? [D, C, B, A] : [A, B, C, D];
      if (smooth) {
        const na: P3 = [0, -(b[0] - o[(i + n - 1) % n][0]), b[1] - o[(i + n - 1) % n][1]], c2 = o[(i + 2) % n], nb: P3 = [0, -(c2[0] - a[0]), c2[1] - a[1]];
        const ns = [na, nb, nb, na].map(norm);
        const base = s.count;
        q.forEach((pt, k) => { this.vert(s, pt, ns[k], pt[0], k === 1 || k === 2 ? len : 0); e(0, 0); });
        s.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      } else this.quad(s, q[0], q[1], q[2], q[3], [u0, 0, u0 + len, u1 - u0], e, nn);
    }
  }

  beam(p: Paint, a: P3, b: P3, t: number) {
    const dir = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const up: P3 = Math.abs(dir[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    const A = norm(cross(dir, up)), B = cross(dir, A), h = t / 2, e = this.paint(p), s = this.solid;
    const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const off = (q: P3, i: number, j: number): P3 => [q[0] + (A[0] * i + B[0] * j) * h, q[1] + (A[1] * i + B[1] * j) * h, q[2] + (A[2] * i + B[2] * j) * h];
    const cs = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
    for (let i = 0; i < 4; i++) {
      const [i0, j0] = cs[i], [i1, j1] = cs[(i + 1) % 4];
      this.quad(s, off(a, i0, j0), off(a, i1, j1), off(b, i1, j1), off(b, i0, j0), [0, 0, t, L], e);
    }
  }

  blob(p: Paint, u: number, v: number, d: number, rx: number, ry: number, rz: number, seg = 8, lump = 0, seed = 0) {
    const e = this.paint(p), s = this.solid, i0 = s.count, rings = Math.max(3, seg >> 1);
    for (let j = 0; j <= rings; j++) for (let i = 0; i <= seg; i++) {
      const th = (j / rings) * Math.PI, ph = (i / seg) * Math.PI * 2;
      const n: P3 = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)];
      const k = 1 + lump * Math.sin((i % seg) * 12.9898 + j * 78.233 + seed) * (j > 0 && j < rings ? 1 : 0);
      this.ao = 0.55 + 0.45 * (1 - j / rings);
      this.vert(s, [u + n[0] * rx * k, v + n[1] * ry * k, d + n[2] * rz * k], n, u + ph * rx, v - th * ry); e(0, 0);
      if (j < rings && i < seg) { const q = i0 + j * (seg + 1) + i; s.idx.push(q, q + 1, q + seg + 2, q, q + seg + 2, q + seg + 1); }
    }
    this.ao = 1;
  }

  with<T>(f: Frame, fn: () => T): T { const prev = this.f; this.f = f; try { return fn(); } finally { this.f = prev; } }
}

export function fan(b: Builder, s: Soup, o: P3, A: P3, B: P3, r: number, seg: number, uv: number[], emit: Emit) {
  const n = cross(A, B), c = s.count, cu = (uv[0] + uv[2]) / 2, cv = (uv[1] + uv[3]) / 2, hu = (uv[2] - uv[0]) / 2, hv = (uv[3] - uv[1]) / 2;
  b.vert(s, o, n, cu, cv); emit(0.5, 0.5);
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
    b.vert(s, [o[0] + (A[0] * x + B[0] * y) * r, o[1] + (A[1] * x + B[1] * y) * r, o[2] + (A[2] * x + B[2] * y) * r], n, cu + hu * x, cv + hv * y); emit(x * 0.5 + 0.5, y * 0.5 + 0.5);
    if (i < seg) s.idx.push(c, c + 1 + i, c + 2 + i);
  }
}

export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: P3): P3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const normalOf = (a: P3, b: P3, c: P3): P3 => norm(cross([b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]));
