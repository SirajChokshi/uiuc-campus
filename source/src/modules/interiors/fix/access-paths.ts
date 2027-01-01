import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, InteriorRoom } from '../api.ts';
import { Grid, cleanPoly, inPoly, inRect, maxRect, overlaps, polyArea, rArea, rPoly, rd, rectOf, rw, type Frame2, type Rect } from '../geom.ts';
import { isCirculation, normKind, type Kind } from '../kinds.ts';
import { Partition } from '../partition.ts';

export interface Rm {
  r: InteriorRoom; p: Polygon; box: Rect; k: Kind; a: number; a0: number;
  way: boolean;
  cost: number;
  least: number; thin: number;
  spare: boolean;
  cut: boolean; gone?: Rm; made?: boolean;
}
export type Terms = Pick<Rm, 'cost' | 'least' | 'thin' | 'spare'>;
interface Line { v: number; a: number; b: number }

export function breadth(p: Polygon) {
  const box = rectOf(p[0]);
  if (p.length === 1 && p[0].length === 4 && polyArea(p) > rArea(box) * 0.98) return Math.min(rw(box), rd(box));
  const g = new Grid(box, Math.max(0.2, Math.sqrt(rArea(box) / 2500)), 0), m = new Uint8Array(g.n);
  g.fill(p, (k) => (m[k] = 1));
  const q = maxRect(m, g.w, [0, 0, g.w, g.h]);
  return q ? Math.min(q[2] - q[0], q[3] - q[1]) * g.cell : 0;
}
const tidy = (l: Polygon[] = []) => l.map((q) => cleanPoly(q, 0.02)).filter((q): q is Polygon => !!q).sort((m, n) => polyArea(n) - polyArea(m));
const sum = (l: Polygon[]) => l.reduce((s, q) => s + polyArea(q), 0);
function minus(p: Polygon, rs: Rect[]) {
  const P = new Partition(p, rs.flatMap((r) => [r.x0, r.x1]), rs.flatMap((r) => [r.z0, r.z1]));
  const m = P.merge(P.pieces.map((c) => (rs.some((r) => inRect(r, c.cx, c.cz)) ? 1 : 0)));
  return { out: tidy(m.get(0)), lost: sum(m.get(1) ?? []) };
}
function union(list: Polygon[]): Polygon | null {
  if (list.length === 1) return list[0];
  const xs: number[] = [], zs: number[] = [];
  for (const p of list) for (const ring of p) for (let n = 0; n < ring.length; n++) {
    const a = ring[n], b = ring[(n + 1) % ring.length];
    if (Math.abs(a[0] - b[0]) > 0.03 && Math.abs(a[1] - b[1]) > 0.03) return null;
    xs.push(a[0]); zs.push(a[1]);
  }
  const boxes = list.map((p) => rectOf(p[0])), P = new Partition(rPoly(rectOf(list.flatMap((p) => p[0]))), xs, zs);
  if (P.pieces.length > 6000) return null;
  const m = P.merge(P.pieces.map((c) => (list.some((p, n) => inRect(boxes[n], c.cx, c.cz) && inPoly(p, c.cx, c.cz)) ? 1 : 0))).get(1) ?? [];
  return m.length === 1 ? cleanPoly(m[0], 0.02) : null;
}

class Heap {
  k = new Float64Array(1024); v = new Int32Array(1024); n = 0;
  push(v: number, k: number) {
    if (this.n === this.k.length) { const K = new Float64Array(this.n * 2), V = new Int32Array(this.n * 2); K.set(this.k); V.set(this.v); this.k = K; this.v = V; }
    const K = this.k, V = this.v;
    let i = this.n++;
    while (i > 0) { const u = (i - 1) >> 1; if (K[u] <= k) break; K[i] = K[u]; V[i] = V[u]; i = u; }
    K[i] = k; V[i] = v;
  }
  pop() {
    const K = this.k, V = this.v, top = V[0], n = --this.n, k = K[n], v = V[n];
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && K[c + 1] < K[c]) c++;
        if (K[c] >= k) break;
        K[i] = K[c]; V[i] = V[c]; i = c;
      }
      K[i] = k; V[i] = v;
    }
    return top;
  }
}

const EFFORT = 60000;

export interface Ask {
  from: (n: number) => boolean;
  to: (n: number) => boolean;
  far: number;
  keep?: (n: number) => boolean;
  near?: (n: number) => boolean;
  past?: (n: number) => boolean;
  split?: boolean;
  leave?: (n: number) => number;
}

export class Sheet {
  rooms: Rm[] = [];
  g: Grid; lab: Int32Array; C: number; N: number; wide: number;
  adj: [number, number][][] = [];
  f: InteriorFloor; F: Frame2; links: XZ[]; tag: string;
  private lines: Line[][] = [[], []];
  private avoid: Uint8Array;
  private effort = EFFORT;
  joints: [string, string][] = [];

  constructor(f: InteriorFloor, F: Frame2, host: string, C: number, N: number, links: XZ[], tag: string, terms: (k: Kind, r: InteriorRoom, a: number) => Terms) {
    this.f = f; this.F = F; this.C = C; this.N = N; this.wide = C * N; this.links = links; this.tag = tag;
    for (const r of f.rooms) {
      const c = r?.polygon && r.kind !== 'void' ? cleanPoly(r.polygon, 0.01) : null;
      if (!c) continue;
      const p = F.polyToLocal(c), a = polyArea(p), k = normKind(r.kind, host);
      this.rooms.push({ r, p, box: rectOf(p[0]), k, a, a0: a, way: isCirculation(k) && !r.unit && !r.home, cut: false, ...terms(k, r, a) });
    }
    const g = (this.g = new Grid(rectOf(this.rooms.flatMap((q) => q.p[0])), C, N + 8)), W = g.w, lab = (this.lab = new Int32Array(g.n).fill(-1));
    this.rooms.map((_, n) => n).sort((m, n) => this.rooms[n].a - this.rooms[m].a).forEach((n) => g.fill(this.rooms[n].p, (k) => (lab[k] = n)));
    for (let k = W; k < g.n - W; k++) if (lab[k] < 0) { if (lab[k - 1] >= 0 && lab[k + 1] >= 0) lab[k] = lab[k - 1]; else if (lab[k - W] >= 0 && lab[k + W] >= 0) lab[k] = lab[k - W]; }
    this.avoid = new Uint8Array(g.n);
    this.survey();
  }

  at(x: number, z: number) { const k = this.g.idx(x, z); return k < 0 ? -1 : this.lab[k]; }

  survey() {
    const { g, lab, rooms } = this, W = g.w, m = new Map<number, number>();
    const bump = (a: number, b: number) => { const key = a < b ? a * 8192 + b : b * 8192 + a; m.set(key, (m.get(key) ?? 0) + this.C); };
    for (let k = 0; k < g.n - W; k++) {
      const a = lab[k]; if (a < 0) continue;
      if (lab[k + 1] >= 0 && lab[k + 1] !== a) bump(a, lab[k + 1]);
      if (lab[k + W] >= 0 && lab[k + W] !== a) bump(a, lab[k + W]);
    }
    this.adj = rooms.map(() => []);
    for (const [key, len] of m) { const a = Math.floor(key / 8192), b = key % 8192; this.adj[a].push([b, len]); this.adj[b].push([a, len]); }
    this.lines = [[], []];
    for (const q of rooms) if (!q.gone) for (const ring of q.p) for (let n = 0; n < ring.length; n++) {
      const a = ring[n], b = ring[(n + 1) % ring.length];
      for (const ax of [0, 1]) if (Math.abs(a[ax] - b[ax]) < 0.04 && Math.abs(a[1 - ax] - b[1 - ax]) > 0.4) this.lines[ax].push({ v: (a[ax] + b[ax]) / 2, a: Math.min(a[1 - ax], b[1 - ax]), b: Math.max(a[1 - ax], b[1 - ax]) });
    }
  }

  private snap(ax: number, v: number, a: number, b: number, tol: number) {
    let best = NaN, bd = tol;
    for (const l of this.lines[ax]) { const d = Math.abs(l.v - v); if (d < bd && Math.min(b, l.b) - Math.max(a, l.a) > 0.3) { bd = d; best = l.v; } }
    return best;
  }

  connect(ask: Ask): number {
    this.avoid.fill(0);
    for (let tries = 0; tries < 3 && this.effort > 0; tries++) {
      const found = this.search(ask);
      if (!found) return -1;
      for (const rs of this.shapes(found)) {
        const id = this.carve(rs, ask);
        if (id >= 0) { this.survey(); return id; }
      }
      for (const k of found.path.slice(Math.floor(found.path.length / 3), Math.ceil((found.path.length * 2) / 3) + 1)) for (let y = -this.N + 1; y < this.N; y++) for (let x = -this.N + 1; x < this.N; x++) this.avoid[k + y * this.g.w + x] = 1;
    }
    return -1;
  }

  private search(ask: Ask) {
    const { g, lab, rooms, N, C } = this, W = g.w;
    const src = Uint8Array.from(rooms, (_, n) => +ask.from(n)), dst = Uint8Array.from(rooms, (_, n) => +ask.to(n)), near = Uint8Array.from(rooms, (_, n) => +(ask.near?.(n) ?? false));
    const goal = rectOf(rooms.flatMap((q, n) => (dst[n] ? q.p[0] : [])));
    const i0 = Math.max(2, g.ci(goal.x0 - ask.far)), i1 = Math.min(W - N - 3, g.ci(goal.x1 + ask.far)), j0 = Math.max(2, g.cj(goal.z0 - ask.far)), j1 = Math.min(g.h - N - 3, g.cj(goal.z1 + ask.far));
    const bw = i1 - i0 + 1, bh = j1 - j0 + 1;
    if (bw < 1 || bh < 1) return null;
    const price = Float32Array.from(rooms, (q) => q.cost);
    const TW = bw + N, tab = new Float64Array(TW * (bh + N)), bar = new Int32Array(TW * (bh + N)), held = new Uint8Array(TW * (bh + N));
    for (const l of this.links) g.forRect({ x0: l[0] - 0.6, z0: l[1] - 0.6, x1: l[0] + 0.6, z1: l[1] + 0.6 }, (k, i, j) => {
      if (i >= i0 && j >= j0 && i < i0 + TW - 1 && j < j0 + bh + N - 1 && lab[k] >= 0 && !rooms[lab[k]].way) held[(j - j0) * TW + i - i0] = 1;
    });
    for (let j = 0; j < bh + N - 1; j++) {
      let c = 0, n = 0;
      for (let i = 0, k = (j0 + j) * W + i0, t = (j + 1) * TW + 1; i < TW - 1; i++, k++, t++) {
        const l = lab[k];
        if (l < 0 || !price[l] || src[l] || dst[l] || held[t - TW - 1]) n++; else c += price[l];
        tab[t] = tab[t - TW] + c; bar[t] = bar[t - TW] + n;
      }
    }
    const sq = new Float32Array(bw * bh).fill(-1), cellOf = (s: number) => (j0 + Math.floor(s / bw)) * W + i0 + (s % bw), far = N * TW + N;
    for (let j = 0; j < bh; j++) for (let i = 0; i < bw; i++) {
      const t = j * TW + i;
      if (bar[t + far] - bar[t + N] - bar[t + N * TW] + bar[t] === 0 && !this.avoid[cellOf(j * bw + i)]) sq[j * bw + i] = ((tab[t + far] - tab[t + N] - tab[t + N * TW] + tab[t]) / (N * N)) * C;
    }
    const step = [1, -1, bw, -bw];
    const side = (k: number, d: number, t: number, off = 1) => (d === 0 ? k + N - 1 + off + t * W : d === 1 ? k - off + t * W : d === 2 ? k + (N - 1 + off) * W + t : k - off * W + t);
    const half = Math.max(2, Math.ceil(N / 2));
    const against = (k: number, d: number, set: Uint8Array) => {
      let hit = 0, o = -1;
      for (let t = 0; t < N; t++) { const l = lab[side(k, d, t)]; if (l >= 0 && set[l]) { hit++; o = l; } }
      return hit === N || (hit >= half && rooms[o].way) ? o : -1;
    };
    const mid = N >> 1, deep = Math.max(2, Math.round(1.5 / C));
    const extra = (k: number, d: number) => {
      const lo = d < 2 ? 3 : 1, hi = d < 2 ? 2 : 0;
      const A = lab[side(k, lo, mid)], B = lab[side(k, hi, mid)], a = lab[side(k, lo, mid, 0)], b = lab[side(k, hi, mid, 0)];
      let c = 0;
      if (A === a && B === b) c += ask.split ? 1.2 : 2.5;
      else if ((A === a && lab[side(k, lo, mid, deep)] !== A) || (B === b && lab[side(k, hi, mid, deep)] !== B)) c += 2;
      if (A < 0 || B < 0) c += 0.6;
      if ((A >= 0 && src[A] && rooms[A].way) || (B >= 0 && src[B] && rooms[B].way)) c += 1.5;
      if ((A >= 0 && near[A]) || (B >= 0 && near[B])) c -= 0.5;
      return c * C;
    };
    const known = new Float32Array(bw * bh * 2).fill(NaN);
    const more = (s: number, d: number) => { const m = s * 2 + (d >> 1); let c = known[m]; if (c !== c) c = known[m] = extra(cellOf(s), d); return c; };
    const dist = new Float32Array(bw * bh * 4).fill(Infinity), prev = new Int32Array(bw * bh * 4).fill(-1), run = new Int16Array(bw * bh * 4), heap = new Heap();
    const turn = 16, jog = Math.round(2 / C), limit = ask.far * 3;
    for (let s = 0; s < sq.length; s++) {
      if (sq[s] < 0) continue;
      const k = cellOf(s);
      for (let d = 0; d < 4; d++) {
        const o = against(k, d ^ 1, src);
        if (o < 0) continue;
        let c = (ask.leave?.(o) ?? 0) + sq[s] * N + extra(k, d) * N;
        if (rooms[o].way) for (let t = 0; t < N; t++) { const l = lab[side(k, d ^ 1, t, deep)]; if (l >= 0 && src[l]) { c -= 4 / N; } }
        dist[s * 4 + d] = c; run[s * 4 + d] = N; heap.push(s * 4 + d, c);
      }
    }
    let end = -1, out = -1, best = Infinity;
    while (heap.n) {
      this.effort--;
      const c = heap.k[0], st = heap.pop();
      if (c >= best || c > limit + 20) break;
      if (c > dist[st] + 1e-3) continue;
      const s = st >> 2, d = st & 3, k = cellOf(s), i = s % bw, j = (s - i) / bw;
      for (let e = 0; e < 4; e++) {
        if (e === (d ^ 1) || against(k, e, dst) < 0) continue;
        const t = c + (e === d ? 0 : 1);
        if (t < best) { best = t; end = st; out = e; }
      }
      for (let e = 0; e < 4; e++) {
        if ((e !== d && run[st] < jog) || e === (d ^ 1) || (e === 0 && i === bw - 1) || (e === 1 && i === 0) || (e === 2 && j === bh - 1) || (e === 3 && j === 0)) continue;
        const n = s + step[e];
        if (sq[n] < 0) continue;
        const t = c + sq[n] + more(n, e) + (e === d ? 0 : turn);
        if (t < dist[n * 4 + e] - 1e-3) { dist[n * 4 + e] = t; prev[n * 4 + e] = st; run[n * 4 + e] = e === d ? run[st] + 1 : 1; heap.push(n * 4 + e, t); }
      }
    }
    if (end < 0) return null;
    const sts: number[] = [];
    for (let st = end; st >= 0; st = prev[st]) sts.push(st);
    sts.reverse();
    if (sts.length * C + this.wide > ask.far + 1) return null;
    return { path: sts.map((st) => cellOf(st >> 2)), dirs: sts.map((st) => st & 3), out };
  }

  private shapes({ path, dirs, out }: { path: number[]; dirs: number[]; out: number }): Rect[][] {
    const { g, C, wide } = this, X = (k: number) => [g.x0 + (k % g.w) * C, g.z0 + Math.floor(k / g.w) * C];
    type Leg = { ax: number; sg: number; v: number; a: number; b: number };
    const legs: Leg[] = [];
    path.forEach((k, n) => {
      const d = dirs[n], ax = d < 2 ? 0 : 1, q = X(k), last = legs[legs.length - 1];
      if (last && last.ax === ax) last.b = q[ax];
      else legs.push({ ax, sg: d & 1 ? -1 : 1, v: q[1 - ax], a: q[ax], b: q[ax] });
    });
    const build = (tol: number) => {
      const L = legs.map((l) => ({ ...l }));
      for (const l of L) {
        const a = Math.min(l.a, l.b), b = Math.max(l.a, l.b) + wide;
        const lo = this.snap(1 - l.ax, l.v, a, b, tol), hi = this.snap(1 - l.ax, l.v + wide, a, b, tol) - wide;
        if (isNaN(lo) && isNaN(hi)) continue;
        l.v = isNaN(hi) || (!isNaN(lo) && Math.abs(lo - l.v) <= Math.abs(hi - l.v)) ? lo : hi;
      }
      const rs: Rect[] = [];
      L.forEach((l, n) => {
        let s = n ? L[n - 1].v : l.a, e = n < L.length - 1 ? L[n + 1].v : l.b;
        s += l.sg > 0 ? 0 : wide; e += l.sg > 0 ? wide : 0;
        const fit = (u: number) => { const v = this.snap(l.ax, u, l.v, l.v + wide, Math.max(0.45, C)); return isNaN(v) ? u : v; };
        if (!n) s = fit(s);
        if (n === L.length - 1 && (out === dirs[dirs.length - 1] || !isNaN(this.snap(l.ax, e, l.v, l.v + wide, 0.3)))) e = fit(e);
        const u0 = Math.min(s, e), u1 = Math.max(s, e);
        rs.push(l.ax ? { x0: l.v, x1: l.v + wide, z0: u0, z1: u1 } : { x0: u0, x1: u1, z0: l.v, z1: l.v + wide });
      });
      return rs;
    };
    const a = build(Math.max(0.6, C * 1.5)), all = [a.map((r, n) => this.fill(r, legs[n].ax)), a, build(0)];
    return all.filter((rs, n) => !n || JSON.stringify(rs) !== JSON.stringify(all[n - 1]));
  }

  private fill(r: Rect, ax: number): Rect {
    const lo = ax ? r.x0 : r.z0, hi = ax ? r.x1 : r.z1, u = ax ? (r.z0 + r.z1) / 2 : (r.x0 + r.x1) / 2, u0 = ax ? r.z0 : r.x0, u1 = ax ? r.z1 : r.x1;
    const at = (v: number) => (ax ? this.at(v, u) : this.at(u, v)), n = at((lo + hi) / 2);
    if (n < 0) return r;
    const edge = (v: number, sg: number) => {
      if (at(v + sg * this.C * 0.6) !== n) return v;
      for (let d = this.C; d <= 1.3; d += this.C / 2) if (at(v + sg * d) !== n) { const e = this.snap(1 - ax, v + sg * d, u0, u1, this.C + 0.1); return isNaN(e) ? v : e; }
      return v;
    };
    const a = edge(lo, -1), b = edge(hi, 1);
    return ax ? { ...r, x0: a, x1: b } : { ...r, z0: a, z1: b };
  }

  private touch(mine: Set<number>, ok: (k: number) => boolean) {
    const W = this.g.w;
    let t = 0;
    for (const k of mine) for (const o of [1, -1, W, -W]) if (!mine.has(k + o) && ok(k + o)) t++;
    return t * this.C;
  }
  private cells(p: Polygon) { const s = new Set<number>(); this.g.fill(p, (k) => s.add(k)); return s; }

  private carve(rs: Rect[], ask: Ask): number {
    const { rooms, lab, g } = this;
    if (rs.some((r) => rw(r) < 0.3 || rd(r) < 0.3)) return -1;
    const edits: [number, Polygon | null][] = [], scraps: Polygon[] = [], halves: [number, Polygon][] = [];
    let cover = 0;
    for (let n = 0; n < rooms.length; n++) {
      const o = rooms[n], hit = rs.filter((r) => overlaps(o.box, r));
      if (o.gone || !hit.length) continue;
      const { out, lost } = minus(o.p, hit);
      if (lost < 0.02) continue;
      cover += lost;
      if (!o.cost || ask.from(n) || ask.to(n)) { if (lost < 0.4) continue; return -1; }
      if (this.links.some((l) => hit.some((r) => inRect(r, l[0], l[1], 0.3)) && inPoly(o.p, l[0], l[1]))) return -1;
      const main = out[0], a = main ? polyArea(main) : 0, w = main ? breadth(main) : 0;
      if (main && a >= o.least && w >= Math.min(o.thin, breadth(o.p) - 0.05) && (sum(out.slice(1)) < 3 || (ask.split && sum(out.slice(1)) < 12 && out.slice(1).every((q) => breadth(q) < 2.2)))) { edits.push([n, main]); scraps.push(...out.slice(1)); }
      else if (ask.split && main && out.length === 2 && a >= o.least && w >= o.thin && polyArea(out[1]) >= 8 && breadth(out[1]) >= o.thin) { edits.push([n, main]); halves.push([n, out[1]]); }
      else if (o.spare) { edits.push([n, null]); scraps.push(...out); }
      else return -1;
    }
    if (!edits.length || cover < (sum(rs.map(rPoly)) - (rs.length - 1) * this.wide ** 2) * 0.85) return -1;
    const parts = [...rs.map(rPoly), ...scraps], mine = new Set<number>();
    for (const p of parts) g.fill(p, (k) => mine.add(k));
    const meets = (set: (n: number) => boolean) => {
      const ok = (k: number) => lab[k] >= 0 && set(lab[k]), t = this.touch(mine, ok);
      return t >= this.wide - this.C * 1.5 || (t >= 0.99 && this.touch(mine, (k) => ok(k) && rooms[lab[k]].way) >= 0.99);
    };
    if (!meets(ask.from) || !meets(ask.to)) return -1;
    if (ask.past && !edits.some(([n]) => ask.past!(n)) && !this.touch(mine, (k) => lab[k] >= 0 && ask.past!(lab[k]))) return -1;
    for (const [n, p] of edits) if (p && ask.keep?.(n) && this.touch(this.cells(p), (k) => mine.has(k) || (lab[k] >= 0 && ask.from(lab[k]))) < 1.3) return -1;

    const given: [number, Polygon, Set<number>][] = [];
    if (edits.every((e) => e[1])) for (const p of scraps.slice()) {
      const c = this.cells(p), by = new Map<number, number>();
      this.touch(c, (k) => { const l = lab[k]; if (l >= 0 && rooms[l].cost && !rooms[l].way && !edits.some((e) => e[0] === l) && !given.some((e) => e[0] === l)) by.set(l, (by.get(l) ?? 0) + 1); return false; });
      const l = [...by].sort((m, o) => o[1] - m[1])[0]?.[0], whole = l === undefined ? null : union([rooms[l].p, p]);
      if (!whole) continue;
      given.push([l, whole, c]); scraps.splice(scraps.indexOf(p), 1);
      for (const k of c) mine.delete(k);
    }
    const beside = new Map<number, number>();
    this.touch(mine, (k) => { const l = lab[k]; if (l >= 0 && rooms[l].k === 'corridor' && rooms[l].way && (ask.from(l) || ask.to(l))) beside.set(l, (beside.get(l) ?? 0) + 1); return false; });
    let into = -1, whole: Polygon | null = null;
    for (const [l] of [...beside].sort((m, o) => o[1] - m[1])) if ((whole = union([rooms[l].p, ...parts]))) { into = l; break; }
    if (!whole) {
      whole = union(parts) ?? (sum(scraps) < 8 && edits.every((e) => e[1]) ? union(rs.map(rPoly)) : null);
      if (!whole) return -1;
      const like = (rooms.find((q) => q.k === 'corridor' && !q.made) ?? rooms.find((q) => q.way))?.r, dress: Partial<InteriorRoom> = {};
      if (like) for (const key of ['finish', 'floorMaterial', 'wallMaterial', 'wallColor', 'ceilingMaterial'] as const) if (like[key]) dress[key] = like[key];
      if (like?.space && like.kind === 'corridor') dress.space = like.space;
      into = rooms.push({ r: { id: `${this.f.level}.${this.tag}${rooms.length}`, kind: 'corridor', polygon: whole, ...dress }, p: whole, box: rectOf(whole[0]), k: 'corridor', a: 0, a0: 0, way: true, cost: 0, least: 0, thin: 0, spare: false, cut: true, made: true }) - 1;
    }
    const ends = new Set<number>();
    this.touch(mine, (k) => { const l = lab[k]; if (l >= 0 && l !== into && rooms[l].way && (ask.from(l) || ask.to(l))) ends.add(l); return false; });
    for (const l of ends) this.joints.push([rooms[into].r.id, rooms[l].r.id]);
    const put = (q: Rm, p: Polygon) => { q.p = p; q.box = rectOf(p[0]); q.a = polyArea(p); q.cut = true; };
    for (const [n, p] of edits) {
      if (p) put(rooms[n], p);
      else { rooms[n].gone = rooms[into]; g.forRect(rooms[n].box, (k) => { if (lab[k] === n) lab[k] = into; }); }
    }
    for (const [l, p, c] of given) { put(rooms[l], p); for (const k of c) lab[k] = l; }
    put(rooms[into], whole);
    for (const k of mine) lab[k] = into;
    for (const [n, p] of halves) {
      const { number: _, capacity: __, furnishings: ___, ...rest } = rooms[n].r, a = polyArea(p);
      const m = rooms.push({ ...rooms[n], r: { ...rest, id: `${rest.id}.b`, polygon: p }, p, box: rectOf(p[0]), a, a0: a, least: a * 0.7, cut: true, made: true }) - 1;
      g.fill(p, (k) => (lab[k] = m));
    }
    return into;
  }

  write() {
    const { f, F, rooms } = this;
    const world = (p: Polygon): Polygon => F.polyToWorld(p).map((ring) => ring.map(([x, z]): XZ => [Math.round(x * 1000) / 1000, Math.round(z * 1000) / 1000]));
    const by = new Map(rooms.filter((q) => !q.made).map((q) => [q.r, q])), out: InteriorRoom[] = [];
    for (const r of f.rooms) { const q = by.get(r); if (!q) out.push(r); else if (!q.gone) out.push(q.cut ? { ...r, polygon: world(q.p) } : r); }
    for (const q of rooms) if (q.made) out.push({ ...q.r, polygon: world(q.p) });
    f.rooms = out;
    const moved = new Map(rooms.filter((q) => q.gone).map((q) => [q.r.id, q.gone!.r.id]));
    if (moved.size && f.openings) f.openings = f.openings.flatMap((o) => {
      if (!o?.between?.some((id) => moved.has(id))) return [o];
      const between = o.between.map((id) => moved.get(id) ?? id);
      return between[0] === between[1] ? [] : [{ ...o, between }];
    });
  }
}
