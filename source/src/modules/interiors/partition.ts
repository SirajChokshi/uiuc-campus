import type { Polygon, XZ } from '../../core/data.ts';
import { area, inRing, rectOf, straighten } from './geom.ts';

const Q = 200;
const q = (v: number) => Math.round(v * Q);

interface Edge { xa: number; za: number; xb: number; zb: number }
export interface Piece {
  i: number;
  xa: number; xb: number; t0: number; t1: number; b0: number; b1: number;
  area: number; cx: number; cz: number;
  nb: { p: number; len: number }[];
  up: number; down: number;
}

const zAt = (e: Edge, x: number) => (x === e.xa ? e.za : x === e.xb ? e.zb : e.za === e.zb ? e.za : Math.round(e.za + ((e.zb - e.za) * (x - e.xa)) / (e.xb - e.xa)));

export class Partition {
  pieces: Piece[] = [];
  private seams: number[][] = [];

  constructor(poly: Polygon, cutX: number[], cutZ: number[]) {
    const edges: Edge[] = [], xset = new Set<number>();
    for (const r of poly) for (let i = 0; i < r.length; i++) {
      const b = r[(i + 1) % r.length];
      let xa = q(r[i][0]), za = q(r[i][1]), xb = q(b[0]), zb = q(b[1]);
      if (xa > xb) [xa, za, xb, zb] = [xb, zb, xa, za];
      xset.add(xa); xset.add(xb);
      if (xa < xb) edges.push({ xa, za, xb, zb });
    }
    const bb = rectOf(poly[0]);
    for (const c of cutX) if (c > bb.x0 && c < bb.x1) xset.add(q(c));
    const zs = [...new Set(cutZ.filter((c) => c > bb.z0 && c < bb.z1).map(q))].sort((a, b) => a - b);
    for (const e of edges) {
      if (e.za === e.zb) continue;
      const lo = Math.min(e.za, e.zb), hi = Math.max(e.za, e.zb);
      for (const z of zs) if (z > lo && z < hi) xset.add(Math.round(e.xa + ((e.xb - e.xa) * (z - e.za)) / (e.zb - e.za)));
    }
    const xs = [...xset].sort((a, b) => a - b);
    edges.sort((a, b) => a.xa - b.xa);
    const seams = xs.map(() => new Set<number>());
    const slabs: number[][] = [];
    let active: Edge[] = [], next = 0;
    for (let i = 0; i + 1 < xs.length; i++) {
      const xa = xs[i], xb = xs[i + 1], xm = (xa + xb) / 2;
      while (next < edges.length && edges[next].xa <= xa) active.push(edges[next++]);
      active = active.filter((e) => e.xb > xa);
      const cross = active.map((e) => ({ e, m: e.za + ((e.zb - e.za) * (xm - e.xa)) / (e.xb - e.xa) })).sort((a, b) => a.m - b.m);
      const list: number[] = [];
      for (let k = 0; k + 1 < cross.length; k += 2) {
        const T = cross[k].e, B = cross[k + 1].e;
        const snap = (z: number) => { for (const c of zs) if (Math.abs(c - z) <= 1) return c; return z; };
        let t0 = snap(zAt(T, xa)), t1 = snap(zAt(T, xb));
        const B0 = Math.max(t0, snap(zAt(B, xa))), B1 = Math.max(t1, snap(zAt(B, xb)));
        let prev = -1;
        const push = (b0: number, b1: number) => {
          const a = ((b0 - t0 + b1 - t1) / 2) * (xb - xa);
          if (a <= 0) { t0 = b0; t1 = b1; prev = -1; return; }
          const id = this.pieces.length;
          const p: Piece = { i, xa, xb, t0, t1, b0, b1, area: a / (Q * Q), cx: xm / Q, cz: (t0 + t1 + b0 + b1) / 4 / Q, nb: [], up: prev, down: -1 };
          if (prev >= 0) {
            const len = (xb - xa) / Q;
            this.pieces[prev].down = id; this.pieces[prev].nb.push({ p: id, len }); p.nb.push({ p: prev, len });
          }
          this.pieces.push(p); list.push(id); prev = id;
          seams[i].add(t0); seams[i].add(b0); seams[i + 1].add(t1); seams[i + 1].add(b1);
          t0 = b0; t1 = b1;
        };
        for (const z of zs) {
          if (z >= (B0 + B1) / 2) break;
          if (z <= (t0 + t1) / 2) continue;
          push(Math.min(B0, Math.max(t0, z)), Math.min(B1, Math.max(t1, z)));
        }
        push(B0, B1);
      }
      const left = slabs[i - 1] ?? [];
      let s = 0;
      for (const id of list) {
        const p = this.pieces[id];
        while (s < left.length && this.pieces[left[s]].b1 <= p.t0) s++;
        for (let k = s; k < left.length && this.pieces[left[k]].t1 < p.b0; k++) {
          const o = this.pieces[left[k]], len = (Math.min(o.b1, p.b0) - Math.max(o.t1, p.t0)) / Q;
          if (len > 0) { p.nb.push({ p: left[k], len }); o.nb.push({ p: id, len }); }
        }
      }
      slabs.push(list);
    }
    this.seams = seams.map((s) => [...s].sort((a, b) => a - b));
  }

  merge(label: ArrayLike<number>): Map<number, Polygon[]> {
    type HE = { ax: number; az: number; bx: number; bz: number; used: boolean };
    const groups = new Map<number, HE[]>();
    const seamSplit = (i: number, lo: number, hi: number) => this.seams[i].filter((z) => z > lo && z < hi);
    this.pieces.forEach((p, id) => {
      const L = label[id];
      if (L < 0) return;
      let g = groups.get(L);
      if (!g) groups.set(L, (g = []));
      const add = (ax: number, az: number, bx: number, bz: number) => { if (ax !== bx || az !== bz) g!.push({ ax, az, bx, bz, used: false }); };
      if (p.up < 0 || label[p.up] !== L) add(p.xa, p.t0, p.xb, p.t1);
      if (p.down < 0 || label[p.down] !== L) add(p.xb, p.b1, p.xa, p.b0);
      const side = (i: number, x: number, lo: number, hi: number, right: boolean) => {
        if (hi <= lo) return;
        const same = p.nb.map((n) => n.p).filter((n) => label[n] === L && this.pieces[n].i === (right ? p.i + 1 : p.i - 1))
          .map((n) => (right ? [this.pieces[n].t0, this.pieces[n].b0] : [this.pieces[n].t1, this.pieces[n].b1]));
        const cuts = [lo, ...seamSplit(i, lo, hi), hi];
        for (let k = 0; k + 1 < cuts.length; k++) {
          const a = cuts[k], b = cuts[k + 1], m = (a + b) / 2;
          if (same.some(([s0, s1]) => m > s0 && m < s1)) continue;
          if (right) add(x, a, x, b); else add(x, b, x, a);
        }
      };
      side(p.i + 1, p.xb, p.t1, p.b1, true);
      side(p.i, p.xa, p.t0, p.b0, false);
    });
    const out = new Map<number, Polygon[]>();
    for (const [L, g] of groups) {
      const from = new Map<string, HE[]>();
      for (const e of g) { const k = `${e.ax},${e.az}`; const l = from.get(k); if (l) l.push(e); else from.set(k, [e]); }
      const outers: XZ[][] = [], holes: XZ[][] = [];
      for (const start of g) {
        if (start.used) continue;
        const ring: XZ[] = [];
        let e: HE | undefined = start;
        while (e && !e.used) {
          e.used = true;
          ring.push([e.ax / Q, e.az / Q]);
          const cands: HE[] = (from.get(`${e.bx},${e.bz}`) ?? []).filter((c: HE) => !c.used);
          if (cands.length <= 1) { e = cands[0]; continue; }
          const dx: number = e.bx - e.ax, dz: number = e.bz - e.az;
          const turn = (c: HE): number => Math.atan2(dx * (c.bz - c.az) - dz * (c.bx - c.ax), dx * (c.bx - c.ax) + dz * (c.bz - c.az));
          e = cands.sort((m, n) => turn(n) - turn(m))[0];
        }
        const r = straighten(ring, 0.004);
        if (r.length < 3) continue;
        const a = area(r);
        if (a > 0.01) outers.push(r); else if (a < -0.01) holes.push(r);
      }
      outers.sort((a, b) => area(b) - area(a));
      const polys: Polygon[] = outers.map((r) => [r]);
      for (const h of holes) {
        const [a, b] = h, l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const px = (a[0] + b[0]) / 2 - ((b[1] - a[1]) / l) * 0.003, pz = (a[1] + b[1]) / 2 + ((b[0] - a[0]) / l) * 0.003;
        const home = [...polys].reverse().find((p) => inRing(p[0], px, pz));
        home?.push(h);
      }
      out.set(L, polys);
    }
    return out;
  }
}
