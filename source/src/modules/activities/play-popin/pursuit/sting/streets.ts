import type { Road, XZ } from '../../../../../core/data.ts';
import { dist, Path, RoadGraph, type CoursePoint } from '../../../graph.ts';
import type { Roads } from '../../../packs/jobs/roads.ts';
import { kit } from '../../../plan.ts';
import { searchFrom, StingStore, type Search } from '../../../pursuit-drive/stinggraph.ts';
import { streetName } from '../chain/places.ts';
import type { Atlas, Place } from '../contract.ts';

export const heading = (a: XZ, b: XZ): XZ => { const d = dist(a, b) || 1; return [(b[0] - a[0]) / d, (b[1] - a[1]) / d]; };
export const dot = (a: XZ, b: XZ) => a[0] * b[0] + a[1] * b[1];
export const dirOf = (yaw: number): XZ => [-Math.sin(yaw), -Math.cos(yaw)];
export const turn = (d: XZ, a: number): XZ => [d[0] * Math.cos(a) - d[1] * Math.sin(a), d[0] * Math.sin(a) + d[1] * Math.cos(a)];

export function line(pts: XZ[], width = 9): Path {
  const out: CoursePoint[] = [];
  for (const at of pts) if (!out.length || dist(out[out.length - 1].at, at) > 1) out.push({ at, width });
  if (out.length < 2) out.push({ at: [pts[0][0] + 1, pts[0][1]], width });
  return new Path(out);
}
export const ptsOf = (p: Path) => p.points.map((q) => q.at);
export const part = (p: Path, from: number, to = p.length) => kit.trim(p, Math.max(0, from), Math.min(p.length, to));
export const endOf = (p: Path) => p.points[p.points.length - 1].at;
export const startOf = (p: Path) => p.points[0].at;
export const dirAt = (p: Path, s: number): XZ => { const q = p.sample(Math.min(Math.max(s, 0), p.length - 0.01)); return [q.dx, q.dz]; };

export function doublesBack(p: Path) {
  for (let s = 8; s < p.length - 8; s += 6) if (dot(dirAt(p, s - 8), dirAt(p, s + 8)) < -0.7) return true;
  return false;
}

export function overlap(a: Path, b: Path, near = 25, from = 0, to = a.length) {
  let n = 0, hit = 0;
  for (let s = from; s <= to; s += 20) { n++; if (b.project(a.sample(s).at).d < near) hit++; }
  return n ? hit / n : 0;
}

interface Edge { at: XZ; a: number; b: number; da: number; db: number; back: boolean; width: number }

const MAJOR: Partial<Record<Road['kind'], number>> = { primary: 1, secondary: 1, tertiary: 1.05, residential: 1.2 };

export class Streets {
  readonly g: RoadGraph;
  private trees = new Map<string, Search>();
  private store: StingStore | null = null;
  private tree(n: number, other: number, limit: number, avoid?: Set<number>) {
    const key = `${n}:${other}:${limit}`, hit = avoid ? undefined : this.trees.get(key);
    if (hit) return hit;
    const shun = new Set(avoid); shun.add(other);
    const t = searchFrom(this.g, this.store, n, limit, shun);
    if (!avoid) { if (this.trees.size > 12) this.trees.clear(); this.trees.set(key, t); }
    return t;
  }
  constructor(roads: Roads, g0?: RoadGraph) {
    if (g0) { this.g = g0; return; }
    const sites = roads.sites, b = sites.data.manifest.bounds, edge = Math.min(150, (b.maxX - b.minX) / 10);
    const g = new RoadGraph(sites.data.roads ?? [], (r) => {
      if (!r.points || r.points.length < 2 || r.tunnel || /private|no/.test(r.tags?.access ?? '') || /private|^no$/.test(r.tags?.motor_vehicle ?? '')) return 0;
      return sites.inBounds(r.points[0], edge) && sites.inBounds(r.points[r.points.length - 1], edge) ? MAJOR[r.kind] ?? 0 : 0;
    }, true, (this.store = new StingStore()));
    if (g.empty) this.store = null;
    this.g = g.empty ? sites.graph('car') : g;
  }
  private wrong(a: number, b: number) { const e = this.g.nodes[a].edges.find((f) => f.to === b); return !e || e.cost > e.len * 5; }

  snap(p: XZ): Edge | null {
    const g = this.g;
    if (g.empty) return null;
    const n0 = g.nearest(p);
    if (n0 < 0) return null;
    let best: Edge | null = null, bd = Infinity;
    const seen = new Set<number>([n0]), queue = [n0], reach = dist(p, g.nodes[n0].at) + 80;
    while (queue.length && seen.size < 400) {
      const a = queue.pop()!, A = g.nodes[a].at;
      for (const e of g.nodes[a].edges) {
        const B = g.nodes[e.to].at, l2 = e.len * e.len || 1;
        const t = Math.min(1, Math.max(0, ((p[0] - A[0]) * (B[0] - A[0]) + (p[1] - A[1]) * (B[1] - A[1])) / l2));
        const at: XZ = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t], d = dist(at, p);
        if (d < bd - 0.01) {
          bd = d;
          best = this.wrong(a, e.to) ? { at, a: e.to, b: a, da: (1 - t) * e.len, db: t * e.len, back: false, width: g.nodes[a].width }
            : { at, a, b: e.to, da: t * e.len, db: (1 - t) * e.len, back: !this.wrong(e.to, a), width: g.nodes[a].width };
        }
        if (!seen.has(e.to) && dist(B, p) < reach) { seen.add(e.to); queue.push(e.to); }
      }
    }
    return best;
  }

  private exits(e: Edge, dir?: XZ) {
    const out = [{ n: e.b, d: e.db, other: e.a, h: heading(this.g.nodes[e.a].at, this.g.nodes[e.b].at) }];
    if (e.back) out.push({ n: e.a, d: e.da, other: e.b, h: heading(this.g.nodes[e.b].at, this.g.nodes[e.a].at) });
    if (!dir) return out;
    out.sort((x, y) => dot(y.h, dir) - dot(x.h, dir));
    return out.slice(0, 1);
  }

  way(a: XZ, b: XZ, o: { dir?: XZ; into?: XZ; shun?: Set<number> } = {}): Path | null {
    const A = this.snap(a), B = this.snap(b);
    if (!A || !B) return null;
    const g = this.g, limit = Math.ceil((dist(a, b) * 2.2 + 500) / 800) * 800;
    let best: Path | null = null, low = Infinity;
    const ins = [{ n: B.a, d: B.da, h: heading(g.nodes[B.a].at, g.nodes[B.b].at), to: B.b }];
    if (B.back) ins.push({ n: B.b, d: B.db, h: heading(g.nodes[B.b].at, g.nodes[B.a].at), to: B.a });
    const ok = o.into ? ins.filter((i) => dot(i.h, o.into!) > 0.2) : ins;
    for (const x of this.exits(A, o.dir)) {
      const gone = dist(g.nodes[x.other].at, A.at);
      if (ok.some((i) => i.to === x.n && i.n === x.other && gone <= i.d)) return line([A.at, B.at], A.width);
      const t = this.tree(x.n, x.other, limit, o.shun);
      for (const i of ok) {
        const c = t.cost(i.n);
        if (c === undefined) continue;
        const ids = t.pathTo(i.n);
        if (ids[ids.length - 2] === i.to || ids[1] === x.other) continue;
        const cost = c + x.d + i.d;
        if (cost < low) { low = cost; best = line([A.at, ...ids.map((n) => g.nodes[n].at), B.at], A.width); }
      }
    }
    return best;
  }

  nodesOn(p: Path, from = 0, to = p.length, near = 30) {
    const out = new Set<number>();
    for (let s = from; s <= to; s += 15) { const q = p.sample(s).at, n = this.g.nearest(q); if (n >= 0 && dist(this.g.nodes[n].at, q) < near) out.add(n); }
    return out;
  }

  private into?: { start: Int32Array; to: Int32Array; len: Float64Array };
  upstream(p: XZ, lo: number, hi: number, dir: XZ): Spot[] {
    const e = this.snap(p), g = this.g;
    if (!e) return [];
    if (!this.into) {
      const N = g.nodes.length, start = new Int32Array(N + 1);
      for (let i = 0; i < N; i++) for (const f of g.nodes[i].edges) if (f.cost < f.len * 5) start[f.to + 1]++;
      for (let i = 0; i < N; i++) start[i + 1] += start[i];
      const fill = start.slice(0, N), to = new Int32Array(start[N]), len = new Float64Array(start[N]);
      for (let i = 0; i < N; i++) for (const f of g.nodes[i].edges) if (f.cost < f.len * 5) { const k = fill[f.to]++; to[k] = i; len[k] = f.len; }
      this.into = { start, to, len };
    }
    const into = this.into;
    const ways = [{ n: e.a, d: e.da, next: e.b }];
    if (e.back) ways.push({ n: e.b, d: e.db, next: e.a });
    ways.sort((x, y) => dot(heading(g.nodes[y.n].at, g.nodes[y.next].at), dir) - dot(heading(g.nodes[x.n].at, g.nodes[x.next].at), dir));
    const w = ways[0], len = new Map<number, number>([[w.n, w.d]]), down = new Map<number, number>([[w.n, -1]]);
    const open: number[] = [w.n], done = new Set<number>([w.next]);
    const buckets: number[][] = [open];
    for (let b = 0; b < buckets.length; b++) for (const n of buckets[b] ?? []) {
      if (done.has(n)) continue;
      done.add(n);
      for (let k = into.start[n]; k < into.start[n + 1]; k++) {
        const f = into.to[k], l = len.get(n)! + into.len[k];
        if (l > hi + 200 || done.has(f) || l >= (len.get(f) ?? Infinity)) continue;
        len.set(f, l); down.set(f, n);
        (buckets[Math.max(b, Math.floor((l - w.d) / 10))] ??= []).push(f);
      }
    }
    const out: Spot[] = [];
    const add = (A: XZ, B: XZ, from: number, l: number, n: number) => {
      for (let m = Math.ceil(Math.max(lo, from) / 40) * 40; m <= Math.min(hi, from + l); m += 40) {
        const f = (m - from) / (l || 1), at: XZ = [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f];
        out.push({ at, len: m, path: () => { const pts: XZ[] = [at]; for (let i = n; i >= 0; i = down.get(i)!) pts.push(g.nodes[i].at); pts.push(e.at); return line(pts, e.width); } });
      }
    };
    add(e.at, g.nodes[w.n].at, 0, w.d, -1);
    for (const [n, l] of len) { const m = down.get(n)!; if (m >= 0) add(g.nodes[m].at, g.nodes[n].at, len.get(m)!, l - len.get(m)!, m); }
    return out;
  }

  toJunction(p: XZ) {
    const g = this.g, n0 = g.nearest(p);
    if (n0 < 0) return 60;
    let best = 60;
    const seen = new Set([n0]), queue = [n0];
    while (queue.length) {
      const n = g.nodes[queue.pop()!], d = dist(n.at, p);
      if (n.edges.length > 2) best = Math.min(best, d);
      for (const e of n.edges) if (!seen.has(e.to) && dist(g.nodes[e.to].at, p) < 120) { seen.add(e.to); queue.push(e.to); }
    }
    return best;
  }

  heads(p: XZ): XZ[] { const e = this.snap(p); return e ? this.exits(e).map((x) => x.h) : []; }

  fan(p: XZ, limit: number, dir?: XZ): Fan {
    const e = this.snap(p), g = this.g;
    const legs = e ? this.exits(e, dir).map((x) => ({ ...x, t: this.tree(x.n, x.other, limit) })) : [];
    const to = (l: (typeof legs)[number], n: number) => line([e!.at, ...l.t.pathTo(n).map((i) => g.nodes[i].at)], e!.width);
    return {
      len: (q) => {
        const n = g.nearest(q);
        let m = Infinity;
        for (const l of legs) m = Math.min(m, (l.t.len(n) ?? Infinity) + l.d + dist(q, g.nodes[n].at));
        return m;
      },
      spots: (lo, hi) => {
        const out: Spot[] = [];
        for (const l of legs) {
          const add = (A: XZ, B: XZ, from: number, len: number, path: () => Path) => {
            for (let m = Math.ceil(Math.max(lo, from) / 40) * 40; m <= Math.min(hi, from + len); m += 40) {
              const f = (m - from) / (len || 1);
              out.push({ at: [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f], len: m, path: () => part(path(), 0, m) });
            }
          };
          add(e!.at, g.nodes[l.n].at, 0, l.d, () => line([e!.at, g.nodes[l.n].at], e!.width));
          l.t.each((n, d) => { for (const f of g.nodes[n].edges) {
            const next = l.t.len(f.to);
            if (next !== undefined && Math.abs(next - d - f.len) < 0.01) add(g.nodes[n].at, g.nodes[f.to].at, d + l.d, f.len, () => to(l, f.to));
          } });
        }
        return out;
      },
    };
  }
}

export interface Spot { at: XZ; len: number; path: () => Path }
export interface Fan { len(q: XZ): number; spots(lo: number, hi: number): Spot[] }

const made = new WeakMap<Roads, Streets>(), free = new WeakMap<Roads, Streets>();
export function streetsOf(roads: Roads): Streets { let s = made.get(roads); if (!s) made.set(roads, (s = new Streets(roads))); return s; }
export function anyWay(roads: Roads): Streets { let s = free.get(roads); if (!s) free.set(roads, (s = new Streets(roads, roads.sites.graph('car')))); return s; }

export const scaleOf = (a: Atlas) => (a.big ? 1 : 0.5);


export const vague = (name: string) => /^[A-Z]{1,2}-?\d+[A-Z]?$/.test(name);

export function called(atlas: Atlas, p: Place) {
  if (!vague(p.name)) return p.name;
  const s = atlas.roads.sites.streetAt(p.stop.center);
  return s ? `Lot ${p.name} off ${streetName(s)}` : `Lot ${p.name}`;
}

export function nameAt(atlas: Atlas, p: XZ, fallback = 'the next corner', street = false): string {
  let best: Place | null = null, bd = street ? 0 : 130 * scaleOf(atlas);
  for (const q of atlas.places) {
    if ((q.setting !== 'landmark' && q.setting !== 'quad' && q.setting !== 'strip') || vague(q.name)) continue;
    const d = Math.min(dist(q.stop.center, p), dist(q.ground, p));
    if (d < bd) { bd = d; best = q; }
  }
  if (best) return best.name;
  const s = atlas.roads.sites.streetAt(p);
  return s ? streetName(s) : fallback;
}
