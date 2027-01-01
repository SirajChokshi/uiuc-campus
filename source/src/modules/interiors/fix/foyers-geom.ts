import type { Polygon, XZ } from '../../../core/data.ts';
import { Grid, area, clamp, cleanPoly, inRing, maxRect, polyArea, rArea, rectOf, straighten, type Rect } from '../geom.ts';


const Q = 1000;
const q = (v: number) => Math.round(v * Q);
const snapQ = (v: number) => q(v) / Q;

interface Edge { xa: number; za: number; xb: number; zb: number; src: number }
interface Cell {
  i: number; xa: number; xb: number; t0: number; t1: number; b0: number; b1: number;
  src: number;
  area: number; cx: number; cz: number;
}

const zAt = (e: Edge, x: number) => (e.za === e.zb ? e.za : Math.round(e.za + ((e.zb - e.za) * (x - e.xa)) / (e.xb - e.xa)));

class Overlay {
  cells: Cell[] = [];
  private slabs: number[] = [];
  private seams: number[][] = [];
  private nb: number[][] = [];

  constructor(srcs: Polygon[], cutX: number[] = [], cutZ: number[] = [], cuts: XZ[][] = [], win?: Rect) {
    const edges: Edge[] = [], xset = new Set<number>();
    const wx0 = win ? q(win.x0) : -Infinity, wx1 = win ? q(win.x1) : Infinity;
    const add = (ring: XZ[], src: number) => {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i], b = ring[(i + 1) % ring.length];
        let xa = q(a[0]), za = q(a[1]), xb = q(b[0]), zb = q(b[1]);
        if (xa > xb) [xa, za, xb, zb] = [xb, zb, xa, za];
        if (xa >= wx0 && xa <= wx1) xset.add(xa);
        if (xb >= wx0 && xb <= wx1) xset.add(xb);
        if (xa < xb && xb > wx0 && xa < wx1) edges.push({ xa, za, xb, zb, src });
      }
    };
    srcs.forEach((p, i) => p.forEach((r) => add(r, i)));
    const zs = new Set(cutZ.map(q));
    for (const r of cuts) add(r, -1);
    if (win) { xset.add(wx0); xset.add(wx1); zs.add(q(win.z0)); zs.add(q(win.z1)); }
    for (const c of cutX) { const v = q(c); if (v >= wx0 && v <= wx1) xset.add(v); }
    const lines = [...zs].sort((a, b) => a - b);
    const slanted = edges.filter((e) => e.za !== e.zb);
    for (const e of slanted) {
      const lo = Math.min(e.za, e.zb), hi = Math.max(e.za, e.zb);
      for (const z of lines) if (z > lo && z < hi) { const x = Math.round(e.xa + ((e.xb - e.xa) * (z - e.za)) / (e.zb - e.za)); if (x >= wx0 && x <= wx1) xset.add(x); }
    }
    const cutting = edges.filter((e) => e.src < 0);
    if (cutting.length) for (const e of edges) {
      if (e.src < 0) continue;
      for (const o of cutting) {
        if (e.za === e.zb && o.za === o.zb) continue;
        const lo = Math.max(e.xa, o.xa, wx0), hi = Math.min(e.xb, o.xb, wx1);
        if (hi <= lo) continue;
        const d0 = zAt(e, lo) - zAt(o, lo), d1 = zAt(e, hi) - zAt(o, hi);
        if (d0 * d1 < 0) xset.add(Math.round(lo + ((hi - lo) * d0) / (d0 - d1)));
      }
    }
    const xs = [...xset].sort((a, b) => a - b);
    edges.sort((a, b) => a.xa - b.xa);
    const wlo = win ? q(win.z0) : -Infinity, whi = win ? q(win.z1) : Infinity;
    const seams: Set<number>[] = xs.map(() => new Set());
    let active: Edge[] = [], next = 0;
    type Span = { m0: number; m1: number; T: Edge; B: Edge; src: number };
    for (let i = 0; i + 1 < xs.length; i++) {
      this.slabs.push(this.cells.length);
      const xa = xs[i], xb = xs[i + 1], xm = (xa + xb) / 2, mid = (e: Edge) => e.za + ((e.zb - e.za) * (xm - e.xa)) / (e.xb - e.xa);
      while (next < edges.length && edges[next].xa <= xa) active.push(edges[next++]);
      active = active.filter((e) => e.xb > xa);
      if (!active.length) continue;
      const cross = active.map((e) => ({ e, m: mid(e) })).sort((a, b) => a.m - b.m);
      const open = new Map<number, { e: Edge; m: number }>(), spans: Span[] = [];
      for (const c of cross) {
        if (c.e.src < 0) continue;
        const o = open.get(c.e.src);
        if (o) { spans.push({ m0: o.m, m1: c.m, T: o.e, B: c.e, src: c.e.src }); open.delete(c.e.src); } else open.set(c.e.src, c);
      }
      if (!spans.length) continue;
      const bounds: { m: number; z0: number; z1: number }[] = [];
      const snap = (z: number) => { for (const c of lines) if (Math.abs(c - z) <= 1) return c; return z; };
      for (const c of cross) bounds.push({ m: c.m, z0: snap(zAt(c.e, xa)), z1: snap(zAt(c.e, xb)) });
      for (const z of lines) if (z >= wlo && z <= whi) bounds.push({ m: z, z0: z, z1: z });
      bounds.sort((a, b) => a.m - b.m || a.z0 - b.z0);
      for (let k = 0; k + 1 < bounds.length; k++) {
        const A = bounds[k], B = bounds[k + 1], m = (A.m + B.m) / 2;
        if (B.m - A.m < 1e-6 || m < wlo || m > whi) continue;
        let src = -1;
        for (const s of spans) if (s.m0 < m && s.m1 > m && (src < 0 || s.src < src)) src = s.src;
        if (src < 0) continue;
        const t0 = A.z0, t1 = A.z1, b0 = Math.max(t0, B.z0), b1 = Math.max(t1, B.z1);
        const a = ((b0 - t0 + b1 - t1) / 2) * (xb - xa);
        if (a <= 0) continue;
        this.cells.push({ i, xa, xb, t0, t1, b0, b1, src, area: a / (Q * Q), cx: xm / Q, cz: (t0 + t1 + b0 + b1) / 4 / Q });
        seams[i].add(t0); seams[i].add(b0); seams[i + 1].add(t1); seams[i + 1].add(b1);
      }
    }
    this.slabs.push(this.cells.length);
    this.seams = seams.map((s) => [...s].sort((a, b) => a - b));
    this.nb = this.cells.map(() => []);
    for (let i = 0; i + 1 < xs.length; i++) {
      const s0 = this.slabs[i], s1 = this.slabs[i + 1];
      let l = i ? this.slabs[i - 1] : 0;
      for (let id = s0; id < s1; id++) {
        const c = this.cells[id];
        if (id > s0) { const u = this.cells[id - 1]; if (u.b0 === c.t0 && u.b1 === c.t1) { this.nb[id].push(id - 1); this.nb[id - 1].push(id); } }
        if (!i) continue;
        while (l < s0 && this.cells[l].b1 <= c.t0) l++;
        for (let k = l; k < s0 && this.cells[k].t1 < c.b0; k++) {
          const o = this.cells[k];
          if (Math.min(o.b1, c.b0) > Math.max(o.t1, c.t0)) { this.nb[id].push(k); this.nb[k].push(id); }
        }
      }
    }
  }

  merge(label: ArrayLike<number>): Map<number, Polygon[]> {
    type HE = { ax: number; az: number; bx: number; bz: number; used: boolean };
    const groups = new Map<number, HE[]>();
    this.cells.forEach((c, id) => {
      const L = label[id];
      if (L < 0) return;
      let g = groups.get(L);
      if (!g) groups.set(L, (g = []));
      const add = (ax: number, az: number, bx: number, bz: number) => { if (ax !== bx || az !== bz) g!.push({ ax, az, bx, bz, used: false }); };
      let up = false, down = false;
      const left: number[][] = [], right: number[][] = [];
      for (const n of this.nb[id]) {
        if (label[n] !== L) continue;
        const o = this.cells[n];
        if (o.i === c.i) { if (n < id) up = true; else down = true; }
        else if (o.i < c.i) left.push([o.t1, o.b1]); else right.push([o.t0, o.b0]);
      }
      if (!up) add(c.xa, c.t0, c.xb, c.t1);
      if (!down) add(c.xb, c.b1, c.xa, c.b0);
      const side = (i: number, x: number, lo: number, hi: number, same: number[][], r: boolean) => {
        if (hi <= lo) return;
        let prev = lo;
        for (const z of this.seams[i]) {
          if (z <= lo || z > hi) continue;
          const m = (prev + z) / 2;
          if (!same.some(([s0, s1]) => m > s0 && m < s1)) { if (r) add(x, prev, x, z); else add(x, z, x, prev); }
          prev = z;
        }
      };
      side(c.i + 1, c.xb, c.t1, c.b1, right, true);
      side(c.i, c.xa, c.t0, c.b0, left, false);
    });
    const out = new Map<number, Polygon[]>();
    for (const [L, g] of groups) {
      const from = new Map<number, HE[]>();
      const key = (x: number, z: number) => (x + 2e7) * 4e7 + (z + 2e7);
      for (const e of g) { const k = key(e.ax, e.az), l = from.get(k); if (l) l.push(e); else from.set(k, [e]); }
      const outers: XZ[][] = [], holes: XZ[][] = [];
      for (const start of g) {
        if (start.used) continue;
        const ring: XZ[] = [];
        let e: HE | undefined = start;
        while (e && !e.used) {
          e.used = true;
          ring.push([e.ax / Q, e.az / Q]);
          const cands: HE[] | undefined = from.get(key(e.bx, e.bz));
          if (!cands) break;
          if (cands.length === 1) { e = cands[0]; continue; }
          const dx: number = e.bx - e.ax, dz: number = e.bz - e.az, free: HE[] = cands.filter((c) => !c.used);
          const turn = (c: HE): number => Math.atan2(dx * (c.bz - c.az) - dz * (c.bx - c.ax), dx * (c.bx - c.ax) + dz * (c.bz - c.az));
          e = free.sort((m, n) => turn(n) - turn(m))[0];
        }
        const r = straighten(ring, 0.004);
        if (r.length < 3) continue;
        const a = area(r);
        if (a > 0.005) outers.push(r); else if (a < -0.005) holes.push(r);
      }
      outers.sort((a, b) => area(b) - area(a));
      const polys: Polygon[] = outers.map((r) => [r]);
      for (const h of holes) {
        const [a, b] = h, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const px = (a[0] + b[0]) / 2 - ((b[1] - a[1]) / l) * 0.003, pz = (a[1] + b[1]) / 2 + ((b[0] - a[0]) / l) * 0.003;
        [...polys].reverse().find((p) => inRing(p[0], px, pz))?.push(h);
      }
      out.set(L, polys);
    }
    return out;
  }
}


export function innerOf(p: Polygon, fine = 2500): Rect {
  const b = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(b) * 0.98) return b;
  const cell = clamp(Math.sqrt(rArea(b) / fine), 0.2, 1.5), g = new Grid(b, cell, 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const r = maxRect(m, g.w, [0, 0, g.w, g.h]);
  if (!r) return { x0: b.x0, z0: b.z0, x1: b.x0, z1: b.z0 };
  const fit = (v: number, edge: number) => (Math.abs(v - edge) < cell * 1.01 ? edge : v);
  return { x0: fit(g.x0 + r[0] * cell, b.x0), z0: fit(g.z0 + r[1] * cell, b.z0), x1: fit(g.x0 + r[2] * cell, b.x1), z1: fit(g.z0 + r[3] * cell, b.z1) };
}

export interface Shared { a: XZ; b: XZ; len: number; n: XZ; mid: XZ }

export function sharedEdges(p: Polygon, o: Polygon, has: (x: number, z: number) => boolean, win?: Rect): Shared[] {
  const out: Shared[] = [];
  for (const ring of p) for (let i = 0; i < ring.length; i++) {
    const A = ring[i], B = ring[(i + 1) % ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    if (L < 0.5) continue;
    if (win && (Math.max(A[0], B[0]) < win.x0 || Math.min(A[0], B[0]) > win.x1 || Math.max(A[1], B[1]) < win.z0 || Math.min(A[1], B[1]) > win.z1)) continue;
    const dx = (B[0] - A[0]) / L, dz = (B[1] - A[1]) / L, nx = dz, nz = -dx;
    const ts = [0, L];
    for (const r of o) for (const v of r) {
      const off = (v[0] - A[0]) * nx + (v[1] - A[1]) * nz;
      if (Math.abs(off) > 0.3) continue;
      const t = (v[0] - A[0]) * dx + (v[1] - A[1]) * dz;
      if (t > 0.02 && t < L - 0.02) ts.push(t);
    }
    ts.sort((m, n) => m - n);
    const at = (t: number): XZ => [A[0] + dx * t, A[1] + dz * t];
    let s = -1;
    for (let k = 0; k <= ts.length - 1; k++) {
      let on = false;
      if (k < ts.length - 1) { const [x, z] = at((ts[k] + ts[k + 1]) / 2); on = has(x + nx * 0.12, z + nz * 0.12); }
      if (on && s < 0) s = ts[k];
      else if (!on && s >= 0) { const e = ts[k]; if (e - s > 0.3) out.push({ a: at(s), b: at(e), len: e - s, n: [nx, nz], mid: at((s + e) / 2) }); s = -1; }
    }
  }
  return out;
}

const tidy = (p: Polygon) => { const e = p.map((r) => r.map(([x, z]): XZ => [snapQ(x), snapQ(z)])); return cleanPoly(e, 0.003) ?? e; };

const biggest = (l: Polygon[]) => l.slice().sort((a, b) => polyArea(b) - polyArea(a));
export function split(p: Polygon, cut: Polygon[]): { inside: Polygon[]; outside: Polygon[] } {
  const O = new Overlay([...cut, p]), n = cut.length;
  const m = O.merge(O.cells.map((c) => (c.src === n ? 0 : inRing(p[0], c.cx, c.cz) && !p.slice(1).some((h) => inRing(h, c.cx, c.cz)) ? 1 : -1)));
  return { inside: biggest((m.get(1) ?? []).map(tidy)), outside: biggest((m.get(0) ?? []).map(tidy)) };
}
export function union(list: Polygon[]): Polygon[] {
  if (list.length < 2) return list.slice();
  const O = new Overlay(list);
  return biggest((O.merge(O.cells.map(() => 0)).get(0) ?? []).map(tidy));
}
