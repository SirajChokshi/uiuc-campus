import type { Polygon, XZ } from '../../../core/data.ts';
import { carving, pieces, prisms, type Carve, type Prism } from '../carve.ts';
import { area, Frame2, inPoly, inRect, inRing, overlaps, rArea, rCenter, rd, rectOf, rw, type Rect } from '../geom.ts';

export type Height = (x: number, z: number) => number;

export const PLAY = 0.15;
export const UNDER = 0.3;
const GAP = 0.9;
const SNAP = 0.01;

export interface Space { poly: Polygon; box: Rect; lo: number; hi: number }

export const spaceOf = (poly: Polygon, lo: number, hi: number): Space => ({ poly, box: rectOf(poly[0]), lo, hi });

export function groundOver(s: Space, ground: Height): number {
  let top = -Infinity;
  const see = (x: number, z: number) => { const g = ground(x, z); if (g > top) top = g; };
  const [cx, cz] = rCenter(s.box), step = Math.max(1, Math.sqrt(rArea(s.box) / 300));
  if (inPoly(s.poly, cx, cz)) see(cx, cz);
  for (const r of s.poly) for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / Math.max(step, 2)));
    for (let k = 0; k < n; k++) see(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n);
  }
  for (let x = s.box.x0 + step / 2; x < s.box.x1; x += step) for (let z = s.box.z0 + step / 2; z < s.box.z1; z += step) if (inPoly(s.poly, x, z)) see(x, z);
  return top > s.lo - PLAY ? top : -Infinity;
}

interface Edge { xa: number; xb: number; za: number; zb: number; of: number }
interface Trap { x0: number; x1: number; a0: number; a1: number; b0: number; b1: number }
const zAt = (e: Edge, x: number) => e.za + ((e.zb - e.za) * (x - e.xa)) / (e.xb - e.xa);
const flat = (t: Trap) => Math.abs(t.a0 - t.a1) < SNAP && Math.abs(t.b0 - t.b1) < SNAP;

export function coverOf(polys: Polygon[]): XZ[][] {
  const edges: Edge[] = [], cuts: number[] = [];
  polys.forEach((p, of) => {
    for (const r of p) for (let i = 0; i < r.length; i++) {
      let [xa, za] = r[i], [xb, zb] = r[(i + 1) % r.length];
      cuts.push(xa);
      if (xa > xb) [xa, za, xb, zb] = [xb, zb, xa, za];
      if (xb - xa > 1e-6) edges.push({ xa, xb, za, zb, of });
    }
  });
  cuts.sort((m, n) => m - n);
  const xs: number[] = [];
  for (const c of cuts) if (!xs.length || c - xs[xs.length - 1] > SNAP) xs.push(c);
  if (xs.length && cuts[cuts.length - 1] > xs[xs.length - 1]) xs[xs.length - 1] = cuts[cuts.length - 1];
  edges.sort((m, n) => m.xa - n.xa);

  const done: Trap[] = [];
  let open: Trap[] = [], live: Edge[] = [], next = 0;
  for (let i = 0; i + 1 < xs.length; i++) {
    const x0 = xs[i], x1 = xs[i + 1], xm = (x0 + x1) / 2;
    while (next < edges.length && edges[next].xa < xm) live.push(edges[next++]);
    live = live.filter((e) => e.xb > xm);
    const hits = live.map((e) => ({ e, z: zAt(e, xm) })).sort((m, n) => m.z - n.z);
    const inside = new Set<number>(), spans: Trap[] = [];
    for (let k = 0; k + 1 < hits.length; k++) {
      const A = hits[k].e, B = hits[k + 1].e;
      if (!inside.delete(A.of)) inside.add(A.of);
      if (!inside.size) continue;
      const t = { x0, x1, a0: zAt(A, x0), a1: zAt(A, x1), b0: zAt(B, x0), b1: zAt(B, x1) }, last = spans[spans.length - 1];
      if (last && Math.max(t.a0 - last.b0, t.a1 - last.b1) < GAP) { last.b0 = t.b0; last.b1 = t.b1; } else spans.push(t);
    }
    const now: Trap[] = [];
    for (const t of spans) {
      if (Math.max(t.b0 - t.a0, t.b1 - t.a1) < SNAP) continue;
      t.a0 = Math.min(t.a0, t.b0); t.a1 = Math.min(t.a1, t.b1);
      const k = flat(t) ? open.findIndex((o) => flat(o) && Math.abs(o.a1 - t.a0) < SNAP && Math.abs(o.b1 - t.b0) < SNAP) : -1;
      if (k < 0) { now.push(t); continue; }
      const o = open.splice(k, 1)[0];
      o.x1 = x1; o.a0 = o.a1 = Math.min(o.a0, t.a0); o.b0 = o.b1 = Math.max(o.b0, t.b0);
      now.push(o);
    }
    done.push(...open);
    open = now;
  }
  done.push(...open);
  const starts = done.slice().sort((m, n) => m.x0 - n.x0), bridges: Trap[] = [];
  let from = 0;
  for (const t of done.slice().sort((m, n) => m.x1 - n.x1)) {
    while (from < starts.length && starts[from].x0 <= t.x1 + 1e-6) from++;
    for (let k = from; k < starts.length && starts[k].x0 - t.x1 < GAP; k++) {
      const u = starts[k], a = Math.max(t.a1, u.a0), b = Math.min(t.b1, u.b0);
      if (b - a > SNAP) bridges.push({ x0: t.x1, x1: u.x0, a0: a, a1: a, b0: b, b1: b });
    }
  }
  done.push(...bridges);
  return done.map((t) => [[t.x0, t.a0], [t.x1, t.a1], [t.x1, t.b1], [t.x0, t.b0]]);
}

export function behind(r: XZ[], x: number, z: number, nx: number, nz: number): XZ[] {
  const out: XZ[] = [], d = (p: XZ) => (p[0] - x) * nx + (p[1] - z) * nz;
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], s = d(a), t = d(b);
    if (s <= 0) out.push(a);
    if ((s < 0 && t > 0) || (s > 0 && t < 0)) { const k = s / (s - t); out.push([a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]); }
  }
  return out.length > 2 && Math.abs(area(out)) > 1e-3 ? out : [];
}

export interface Sill { x: number; z: number; nx: number; nz: number; half: number; y: number }

const prism = (ring: XZ[], lo: number, hi: number): Prism => ({ ring: area(ring) < 0 ? ring.slice().reverse() : ring, box: rectOf(ring), lo, hi });

export function stopAt(list: Prism[], sills: readonly Sill[], reach = 1): Prism[] {
  for (const s of sills) {
    const ux = -s.nz, uz = s.nx, at = (a: number, o: number): XZ => [s.x + s.nx * a + ux * o, s.z + s.nz * a + uz * o];
    const box = rectOf([at(0, -s.half), at(reach, -s.half), at(reach, s.half), at(0, s.half)]);
    list = list.flatMap((q) => {
      if (!overlaps(q.box, box) || s.y < q.lo - 0.5 || s.y > q.hi) return [q];
      const far = Math.max(...q.ring.map((p) => (p[0] - s.x) * s.nx + (p[1] - s.z) * s.nz));
      if (far <= 1e-3 || far > reach) return [q];
      const L = at(0, -s.half), R = at(0, s.half);
      const mid = behind(behind(q.ring, L[0], L[1], -ux, -uz), R[0], R[1], ux, uz);
      if (!mid.length || !behind(mid, s.x, s.z, -s.nx, -s.nz).length) return [q];
      return [behind(q.ring, L[0], L[1], ux, uz), behind(q.ring, R[0], R[1], -ux, -uz), behind(mid, s.x, s.z, s.nx, s.nz)].filter((r) => r.length).map((r) => prism(r, q.lo, q.hi));
    });
  }
  return list;
}

function bridges(s: Space, near: readonly Space[], out: Prism[]) {
  const sign = area(s.poly[0]) < 0 ? -1 : 1, r = s.poly[0];
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.2) continue;
    const tx = (b[0] - a[0]) / len, tz = (b[1] - a[1]) / len, nx = tz * sign, nz = -tx * sign;
    for (const o of near) {
      const q = o.poly[0];
      for (let j = 0; j < q.length; j++) {
        const c = q[j], d = q[(j + 1) % q.length];
        const oc = (c[0] - a[0]) * nx + (c[1] - a[1]) * nz, od = (d[0] - a[0]) * nx + (d[1] - a[1]) * nz;
        if (Math.max(oc, od) < 0.02 || Math.min(oc, od) < -0.05 || Math.max(oc, od) > GAP || Math.abs(oc - od) > 0.3) continue;
        const tc = (c[0] - a[0]) * tx + (c[1] - a[1]) * tz, td = (d[0] - a[0]) * tx + (d[1] - a[1]) * tz;
        const t0 = Math.max(0, Math.min(tc, td)), t1 = Math.min(len, Math.max(tc, td));
        if (t1 - t0 < 0.2) continue;
        const w = Math.max(oc, od) + 0.02, P = (t: number, k: number): XZ => [a[0] + tx * t + nx * k, a[1] + tz * t + nz * k];
        out.push(prism([P(t0, -0.02), P(t1, -0.02), P(t1, w), P(t0, w)], Math.min(s.lo, o.lo) - UNDER, Math.max(s.hi, o.hi)));
      }
    }
  }
}

const grown = (r: Rect, d: number): Rect => ({ x0: r.x0 - d, z0: r.z0 - d, x1: r.x1 + d, z1: r.z1 + d });

export function volumes(cut: readonly Space[], all: readonly Space[], wall: number): Prism[] {
  if (!cut.length) return [];
  const groups = new Map<string, Space[]>();
  for (const s of cut) { const k = `${Math.round(s.lo * 20)}:${Math.round(s.hi * 4)}`, g = groups.get(k); if (g) g.push(s); else groups.set(k, [s]); }
  const big = cut.reduce((m, s) => (rArea(s.box) > rArea(m.box) ? s : m)), F = Frame2.of(big.poly[0]);
  const out: Prism[] = [];
  for (const g of groups.values()) {
    const lo = Math.min(...g.map((s) => s.lo)) - UNDER, hi = Math.max(...g.map((s) => s.hi));
    const each = g.flatMap((s) => prisms(s.poly, lo, hi, wall));
    const cover = g.length > 1 ? coverOf(g.map((s) => F.polyToLocal(s.poly))) : [];
    const merged = g.length > 1 && cover.length <= each.length * 2 + 4;
    if (merged) for (const r of cover) out.push(...prisms(F.polyToWorld([r]), lo, hi, wall)); else out.push(...each);
    const mine = new Set(merged ? g : []);
    for (const s of g) {
      const B = grown(s.box, GAP), near = all.filter((o) => o !== s && !mine.has(o) && o.lo < s.hi - 1 && s.lo < o.hi - 1 && overlaps(B, o.box));
      if (near.length) bridges(s, near, out);
    }
  }
  return out;
}

export function alone(s: Space, all: readonly Space[], wall: number): Prism[] {
  const out = prisms(s.poly, s.lo - UNDER, s.hi, wall), B = grown(s.box, GAP);
  bridges(s, all.filter((o) => o !== s && overlaps(B, o.box)), out);
  return out;
}

export const exact = (poly: Polygon, lo: number, hi: number): Prism[] => pieces(poly).map((r) => prism(r, lo, hi));

export const joined = (...list: (Carve | null | undefined)[]): Carve | null => {
  const have = list.filter((c): c is Carve => !!c);
  return have.length < 2 ? have[0] ?? null : carving(have.flatMap((c) => c.prisms), have.flatMap((c) => c.zones));
};

export class Within {
  private cells = new Map<number, Prism[]>();
  private all: Rect; private lo: number; private hi: number; private pad: number;
  private static C = 8;
  constructor(list: readonly Prism[], pad = 0.6) {
    this.pad = pad;
    this.all = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }; this.lo = Infinity; this.hi = -Infinity;
    const C = Within.C;
    for (const q of list) {
      const b = grown(q.box, pad);
      this.all = { x0: Math.min(this.all.x0, b.x0), z0: Math.min(this.all.z0, b.z0), x1: Math.max(this.all.x1, b.x1), z1: Math.max(this.all.z1, b.z1) };
      this.lo = Math.min(this.lo, q.lo); this.hi = Math.max(this.hi, q.hi);
      for (let i = Math.floor(b.x0 / C); i <= Math.floor(b.x1 / C); i++) for (let j = Math.floor(b.z0 / C); j <= Math.floor(b.z1 / C); j++) {
        const k = i * 65536 + j, l = this.cells.get(k);
        if (l) l.push(q); else this.cells.set(k, [q]);
      }
    }
  }
  has(x: number, y: number, z: number) {
    if (y < this.lo - 1 || y > this.hi || !inRect(this.all, x, z)) return false;
    const l = this.cells.get(Math.floor(x / Within.C) * 65536 + Math.floor(z / Within.C));
    if (!l) return false;
    for (const q of l) {
      if (y < q.lo - 1 || y > q.hi || !inRect(q.box, x, z, this.pad)) continue;
      if (inRing(q.ring, x, z)) return true;
      if (!this.pad) continue;
      let inside = true;
      for (let i = 0; i < q.ring.length && inside; i++) {
        const a = q.ring[i], b = q.ring[(i + 1) % q.ring.length], dx = b[0] - a[0], dz = b[1] - a[1];
        if ((dx * (z - a[1]) - dz * (x - a[0])) / (Math.hypot(dx, dz) || 1) < -this.pad) inside = false;
      }
      if (inside) return true;
    }
    return false;
  }
}
