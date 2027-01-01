import * as THREE from 'three';
import { vehicleGeometry as geometry } from '../mesh.ts';
import type { Part } from '../model.ts';
import { fitPanes, keepPanes } from '../panes.ts';
import { bufOf, idxOf, S } from './scan.ts';
import { finish, pace, type Steps } from './steps.ts';

export type Plane = [number, number, number, number];
export interface Volume { planes: Plane[]; lo: number[]; hi: number[] }
const indexFor = (n: number, verts: number) => (verts > 65535 ? new Uint32Array(n) : new Uint16Array(n));
const index = (a: number[], verts: number) => { const I = indexFor(a.length, verts); I.set(a); return I; };

export class Soup {
  buf = new Float32Array(S * 256); n = 0; idx: number[] = [];
  private map = new Map<number, number>();
  private src: Float32Array | null;
  constructor(src: Float32Array | null = null) { this.src = src; }
  add(from: ArrayLike<number>, o = 0) {
    if ((this.n + 1) * S > this.buf.length) { const b = new Float32Array(this.buf.length * 2); b.set(this.buf); this.buf = b; }
    const w = this.n * S;
    for (let q = 0; q < S; q++) this.buf[w + q] = from[o + q];
    return this.n++;
  }
  vert(i: number) {
    let k = this.map.get(i);
    if (k === undefined) this.map.set(i, (k = this.add(this.src!, i * S)));
    return k;
  }
  poly(p: ArrayLike<number>[]) {
    const base = this.n;
    for (const v of p) this.add(v);
    for (let i = 1; i + 1 < p.length; i++) this.idx.push(base, base + i, base + i + 1);
  }
  carve(from: Float32Array, p: number[]) {
    const base = this.n;
    for (let i = 0; i < p.length; i++) this.add(from, p[i]);
    for (let i = 1; i + 1 < p.length; i++) this.idx.push(base, base + i, base + i + 1);
  }
  seal() { this.src = null; this.map.clear(); this.buf = this.buf.slice(0, this.n * S); return this; }
  append(o: Soup) {
    const base = this.n;
    for (let i = 0; i < o.n; i++) this.add(o.buf, i * S);
    for (const i of o.idx) this.idx.push(base + i);
  }
  geo() { return geometry(this.buf.slice(0, this.n * S), index(this.idx, this.n)); }
}

export function join(parts: Part[]): Part {
  if (parts.length === 1) return parts[0];
  const bufs = parts.map((p) => bufOf(p.geo)), buf = new Float32Array(bufs.reduce((n, b) => n + b.length, 0));
  const idx = indexFor(parts.reduce((n, p) => n + idxOf(p.geo).length, 0), buf.length / S);
  let w = 0;
  let o = 0;
  parts.forEach((p, i) => {
    buf.set(bufs[i], o);
    const I = idxOf(p.geo), base = o / S;
    for (let t = 0; t < I.length; t++) idx[w++] = I[t] + base;
    o += bufs[i].length;
  });
  return { ...parts[0], geo: geometry(buf, idx) };
}
export function gather(parts: Part[]): Part[] {
  const plain = parts.filter((p) => !p.skin && !p.glass);
  return plain.length < 2 ? parts : [...parts.filter((p) => !plain.includes(p)), join(plain)];
}

const dist = (p: Plane, v: ArrayLike<number>, o = 0) => p[0] * v[o] + p[1] * v[o + 1] + p[2] * v[o + 2] + p[3];

export function holds(v: Volume, b: Float32Array, o: number) {
  const y = b[o + 1], z = b[o + 2];
  if (z < v.lo[2] || z > v.hi[2] || y < v.lo[1] || y > v.hi[1]) return false;
  for (let i = 0; i < v.planes.length; i++) if (dist(v.planes[i], b, o) < 0) return false;
  return true;
}

export function prism(outline: [number, number][], side: number, extra: Plane[]): Volume {
  let area = 0;
  outline.forEach(([z, y], i) => { const [z2, y2] = outline[(i + 1) % outline.length]; area += z * y2 - z2 * y; });
  const planes: Plane[] = [], s = area > 0 ? 1 : -1;
  outline.forEach(([z, y], i) => {
    const [z2, y2] = outline[(i + 1) % outline.length], ez = z2 - z, ey = y2 - y, l = Math.hypot(ez, ey);
    if (l < 1e-4) return;
    const nz = (-ey / l) * s, ny = (ez / l) * s;
    planes.push([0, ny, nz, -(nz * z + ny * y)]);
  });
  planes.push(...extra);
  const zs = outline.map((q) => q[0]), ys = outline.map((q) => q[1]);
  return { planes, lo: [side < 0 ? -9 : -0.1, Math.min(...ys), Math.min(...zs)], hi: [side < 0 ? 0.1 : 9, Math.max(...ys), Math.max(...zs)] };
}

type Poly = number[];

class Clipper {
  b = new Float32Array(S * 256);
  n = 0;
  glass = false;
  reset(b: Float32Array, A: number, B: number, C: number): Poly[] {
    for (let q = 0; q < S; q++) { this.b[q] = b[A + q]; this.b[S + q] = b[B + q]; this.b[2 * S + q] = b[C + q]; }
    this.n = 3;
    return [[0, S, 2 * S]];
  }
  private between(a: number, c: number, t: number) {
    if ((this.n + 1) * S > this.b.length) { const nb = new Float32Array(this.b.length * 2); nb.set(this.b); this.b = nb; }
    const v = this.b, o = this.n++ * S;
    for (let k = 0; k < 15; k++) v[o + k] = v[a + k] + (v[c + k] - v[a + k]) * t;
    v[o + 11] = v[a + 11]; if (!this.glass) v[o + 12] = v[a + 12];
    for (let k = 15; k < S; k++) v[o + k] = v[a + k];
    return o;
  }
  sideArea(p: Poly) {
    const b = this.b; let a = 0;
    for (let i = 0; i < p.length; i++) { const u = p[i], v = p[(i + 1) % p.length]; a += b[u + 2] * b[v + 1] - b[v + 2] * b[u + 1]; }
    return Math.abs(a) / 2;
  }

  bite(poly: Poly, planes: Plane[], rest: Poly[]): Poly | null {
    const out0 = rest.length;
    for (let f = 0; f < planes.length; f++) {
      const q = planes[f], qa = q[0], qb = q[1], qc = q[2], qd = q[3], b = this.b;
      let inN = 0;
      for (let i = 0; i < poly.length; i++) { const o = poly[i]; if (qa * b[o] + qb * b[o + 1] + qc * b[o + 2] + qd >= 0) inN++; }
      if (inN === poly.length) continue;
      if (!inN) { if (rest.length > out0) rest.length = out0; return null; }
      if (rest.length === out0) {
        for (let g = f + 1; g < planes.length; g++) {
          const r = planes[g]; let i = 0;
          while (i < poly.length && dist(r, b, poly[i]) < -1e-5) i++;
          if (i === poly.length) return null;
        }
      }
      const inn: Poly = [], out: Poly = [];
      let a = poly[0], da = dist(q, b, a);
      for (let i = 0; i < poly.length; i++) {
        const c = poly[i + 1 < poly.length ? i + 1 : 0], dc = dist(q, this.b, c);
        (da >= 0 ? inn : out).push(a);
        if ((da >= 0) !== (dc >= 0)) {
          const v = this.between(a, c, da / (da - dc));
          inn.push(v); out.push(v);
        }
        a = c; da = dc;
      }
      if (out.length > 2) rest.push(out);
      if (inn.length < 3) { if (rest.length > out0) rest.length = out0; return null; }
      poly = inn;
    }
    return poly;
  }
}

type Hole = { tris: number[]; rest: Soup };
export type Holes = Hole[];

function* withoutHoles(I: Uint16Array | Uint32Array, holes: Holes): Steps<Uint16Array | Uint32Array | null> {
  const N = I.length / 3, gone = new Uint8Array(N), left = I.length - 3 * mark(gone, holes);
  if (!left) return null;
  const idx = I instanceof Uint32Array ? new Uint32Array(left) : new Uint16Array(left);
  for (let i = 0, w = 0; i < N;) {
    const to = Math.min(N, i + pace(24000));
    w = copyKept(I, gone, idx, i, to, w); i = to;
    if (i < N) yield;
  }
  return idx;
}
function mark(gone: Uint8Array, holes: Holes) {
  let n = 0;
  for (const h of holes) { const T = h.tris; for (let i = 0; i < T.length; i++) if (!gone[T[i]]) { gone[T[i]] = 1; n++; } }
  return n;
}
function copyKept(I: Uint16Array | Uint32Array, gone: Uint8Array, idx: Uint16Array | Uint32Array, from: number, to: number, w: number) {
  for (let i = from; i < to; i++) if (!gone[i]) { idx[w++] = I[i * 3]; idx[w++] = I[i * 3 + 1]; idx[w++] = I[i * 3 + 2]; }
  return w;
}

interface Cut {
  keep: number; all: Volume[]; hull: number[]; clipper: Clipper; area: number;
  b: Float32Array; I: ArrayLike<number>; soup: Soup; list: number[]; whole: Set<number> | undefined; hole: Hole; at: number;
}

function cutSome(c: Cut, budget: number) {
  const { b, I, soup: s, list, whole: W, all, keep, clipper, hole } = c, [hx0, hy0, hz0, hx1, hy1, hz1] = c.hull;
  let left: Poly[] = [], todo: Poly[] = [];
  for (; c.at < list.length && budget > 0; budget--) {
    const t = list[c.at++], ia = I[t], ib = I[t + 1], ic = I[t + 2], A = ia * S, B = ib * S, C = ic * S;
    let full = W?.has(t) ? 0 : -1, some = false;
    if (full < 0) {
      const za = b[A + 2], zb = b[B + 2], zc = b[C + 2];
      if ((za >= hz1 && zb >= hz1 && zc >= hz1) || (za <= hz0 && zb <= hz0 && zc <= hz0)) continue;
      const x0 = Math.min(b[A], b[B], b[C]), x1 = Math.max(b[A], b[B], b[C]), y0 = Math.min(b[A + 1], b[B + 1], b[C + 1]), y1 = Math.max(b[A + 1], b[B + 1], b[C + 1]);
      const z0 = Math.min(za, zb, zc), z1 = Math.max(za, zb, zc);
      if (y1 <= hy0 || y0 >= hy1 || x1 < hx0 || x0 > hx1) continue;
      budget -= 2;
      for (let i = 0; i < all.length; i++) {
        const v = all[i];
        if (z1 <= v.lo[2] || z0 >= v.hi[2] || y1 <= v.lo[1] || y0 >= v.hi[1] || x1 < v.lo[0] || x0 > v.hi[0]) continue;
        budget -= 1;
        let inside = true, none = false;
        for (let f = 0; f < v.planes.length; f++) {
          const q = v.planes[f], n = (dist(q, b, A) >= 0 ? 1 : 0) + (dist(q, b, B) >= 0 ? 1 : 0) + (dist(q, b, C) >= 0 ? 1 : 0);
          if (!n) { none = true; break; }
          if (n < 3) inside = false;
        }
        if (none) continue;
        if (inside && (i < keep || !some)) { full = i; break; }
        some = true;
        if (inside) break;
      }
    }
    if (full >= 0) {
      budget -= 4;
      hole.tris.push(t / 3);
      if (full < keep) {
        c.area += Math.abs((b[B + 2] - b[A + 2]) * (b[C + 1] - b[A + 1]) - (b[C + 2] - b[A + 2]) * (b[B + 1] - b[A + 1])) / 2;
        s.idx.push(s.vert(ia), s.vert(ib), s.vert(ic));
      }
    } else if (some) {
      budget -= 40;
      todo = clipper.reset(b, A, B, C);
      let hit = false;
      for (let i = 0; i < all.length && todo.length; i++) {
        const v = all[i];
        left.length = 0;
        for (let j = 0; j < todo.length; j++) {
          const poly = todo[j], part = clipper.bite(poly, v.planes, left);
          budget -= 4;
          if (!part) { left.push(poly); continue; }
          hit = true;
          if (i < keep) { c.area += clipper.sideArea(part); s.carve(clipper.b, part); }
        }
        const was = todo; todo = left; left = was;
      }
      if (hit) { hole.tris.push(t / 3); for (const q of todo) hole.rest.carve(clipper.b, q); }
    }
  }
}

function takeSome(h: Hole, s: Soup, I: ArrayLike<number>, list: number[]) {
  for (const t of list) { h.tris.push(t / 3); s.idx.push(s.vert(I[t]), s.vert(I[t + 1]), s.vert(I[t + 2])); }
}

export class Carving {
  readonly parts: Part[];
  holes: Holes[] = [];
  constructor(parts: Part[]) {
    this.parts = parts;
    for (const p of parts) if (p.glass) fitPanes(p.geo);
  }

  begin(): Holes { return this.parts.map(() => ({ tris: [], rest: new Soup() })); }

  *take(now: Holes, tris: number[][]): Steps<Part[]> {
    const out: Part[] = [];
    for (let k = 0; k < tris.length; k++) {
      const list = tris[k];
      if (!list.length) continue;
      const p = this.parts[k], I = idxOf(p.geo), s = new Soup(bufOf(p.geo));
      for (let i = 0, n; i < list.length; i += n) { n = pace(1024); takeSome(now[k], s, I, n === Infinity ? list : list.slice(i, i + n)); yield; }
      out.push({ ...p, geo: s.geo() });
    }
    return out;
  }

  *cut(now: Holes, keep: Volume[], clear: Volume[], near: number[][], least: number, whole?: Set<number>[]): Steps<{ parts: Part[]; area: number }> {
    const out: Part[] = [], all = [...keep, ...clear], marks = this.begin();
    const hull = [...[0, 1, 2].map((i) => Math.min(...all.map((v) => v.lo[i]))), ...[0, 1, 2].map((i) => Math.max(...all.map((v) => v.hi[i])))];
    const W0 = whole?.some((w) => w.size) ? whole : undefined, clipper = new Clipper();
    let area = 0;
    for (let k = 0; k < this.parts.length; k++) {
      if (!near[k].length) continue;
      const p = this.parts[k], b = bufOf(p.geo), s = new Soup(b);
      clipper.glass = !!p.glass;
      const c: Cut = { keep: keep.length, all, hull, clipper, area, b, I: idxOf(p.geo), soup: s, list: near[k], whole: W0?.[k], hole: marks[k], at: 0 };
      for (;;) { cutSome(c, pace(1500)); yield; if (c.at >= c.list.length) break; }
      area = c.area;
      if (s.n) { out.push({ ...p, geo: s.geo() }); yield; }
    }
    if (area < least || !out.length) return { parts: [], area: 0 };
    marks.forEach((M, k) => {
      const H = now[k];
      if (!H.tris.length && !H.rest.n) now[k] = M;
      else { for (const t of M.tris) H.tris.push(t); H.rest.append(M.rest); }
    });
    return { parts: out, area };
  }

  body(open: number[], extra: Part[] = []) { return finish(this.opening(open, extra)); }

  *opening(open: number[], extra: Part[] = []): Steps<{ parts: Part[]; made: Part[] }> {
    const parts: Part[] = [], made: Part[] = [], plain = [...extra];
    for (let k = 0; k < this.parts.length; k++) {
      const p = this.parts[k], holes = open.map((n) => this.holes[n][k]).filter((h) => h.tris.length);
      if (!holes.length) { parts.push(p); continue; }
      const idx = yield* withoutHoles(idxOf(p.geo), holes);
      if (idx) {
        const g = new THREE.BufferGeometry();
        for (const [name, a] of Object.entries(p.geo.attributes)) g.setAttribute(name, a);
        g.setIndex(new THREE.BufferAttribute(idx, 1));
        g.boundingSphere = p.geo.boundingSphere; g.boundingBox = p.geo.boundingBox; g.userData.shared = g.userData.lent = true;
        const q = { ...p, geo: g }; parts.push(q); made.push(q);
        yield;
      }
      const bits = holes.filter((h) => h.rest.n);
      if (!bits.length) continue;
      let q: Part;
      if (bits.length === 1) q = { ...p, geo: bits[0].rest.geo() };
      else {
        const verts = bits.reduce((s, h) => s + h.rest.n, 0), buf = new Float32Array(verts * S);
        const all = indexFor(bits.reduce((s, h) => s + h.rest.idx.length, 0), verts);
        let base = 0, w = 0;
        for (const h of bits) { buf.set(h.rest.buf.subarray(0, h.rest.n * S), base * S); for (const i of h.rest.idx) all[w++] = i + base; base += h.rest.n; }
        q = { ...p, geo: geometry(buf, all) };
      }
      if (p.glass) keepPanes(q.geo);
      if (!p.skin && !p.glass) plain.push(q); else { parts.push(q); made.push(q); }
      yield;
    }
    if (plain.length) { const q = join(plain); parts.push(q); if (!extra.includes(q)) made.push(q); }
    return { parts, made };
  }
}
