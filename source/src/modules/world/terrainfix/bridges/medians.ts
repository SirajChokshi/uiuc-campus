
import type { Prop, XZ } from '../../../../core/data.ts';
import type { Edge, Graph } from '../../graph.ts';
import type { Patch } from '../../grounds.ts';
import { CURB_H, hwAt, type Band, type Corner, type Layout, type Side, type Street } from '../../layout.ts';
import { Grid, bbox, clamp, dist, inRing, lerp } from '../../util.ts';

const NARROW = 1.6;
const SWELL = 1.8;
const SLIM = 0.75;
const TIP = 0.62;
const SHORTEST = 12, STEP = 1;
const NONE: Side = { curb: false, verge: 0, walk: 0 };

export interface MedianRow { st: Street; s: number; o: Street; os: number; p: XZ; q: XZ; gap: number;   d: number }
export interface Median { rows: MedianRow[]; raised: boolean;   joined: [boolean, boolean];   noses: (XZ[] | null)[] }

const way = (e: Edge) => (e.road.name ?? '').replace(/^(North|South|East|West) /, '');
const half = (st: Street) => { const e = st.e; return e.cls === 'drive' && e.oneway && !e.hidden && !e.bridge && !st.prof && !st.minor && !st.inLot && e.rank >= 3 && !!e.road.name; };
const recorded = (e: Edge) => !!(e.road.surface ?? e.tags.surface);

class Twins {
  g: Graph; streets: Street[]; near = new Map<Street, Street[]>();
  constructor(g: Graph, streets: Street[]) { this.g = g; this.streets = streets; }
  of(st: Street) {
    let out = this.near.get(st);
    if (out) return out;
    this.near.set(st, (out = []));
    const e = st.e, b = bbox(e.line.p), name = way(e), r = e.hw + 18;
    for (const { e: q } of this.g.segs.box(b.minX - r, b.minZ - r, b.maxX + r, b.maxZ + r)) {
      if (q === e || !q.oneway || q.cls !== 'drive') continue;
      const o = this.streets[q.i];
      if (o && !out.includes(o) && half(o) && way(q) === name) out.push(o);
    }
    return out;
  }
  at(st: Street, s: number, most: number) {
    const [x, z, dx, dz] = st.e.line.at(s), P = this.pr;
    let best: { o: Street; os: number; gap: number } | null = null;
    for (const o of this.of(st)) {
      const L = o.e.line;
      L.probeAll(x, z, P);
      const { s: os, d, off } = P;
      if (off >= 0 || Math.abs(d + off) > 0.05) continue;
      const gap = d - hwAt(st, s) - hwAt(o, os);
      if (gap >= (best ? best.gap : most)) continue;
      const [tx, tz, ex, ez] = L.at(os);
      if (ex * dx + ez * dz < -0.9 && -(tx - x) * dz + (tz - z) * dx < 0) best = { o, os, gap };
    }
    return best;
  }
  private pr = { s: 0, d: 0, off: 0 };
}

export function matchTwins(g: Graph, streets: Street[]) {
  const T = new Twins(g, streets);
  for (const st of streets) {
    if (!half(st) || recorded(st.e)) continue;
    const len = st.e.line.len;
    for (const f of [0.5, 0.3, 0.7]) {
      const t = T.at(st, len * f, 6);
      if (t && recorded(t.o.e) && (t.o.s.key === 'concrete' || t.o.s.key === 'asphalt')) { st.s = t.o.s; break; }
    }
  }
}

function chains(streets: Street[]) {
  const on = (st: Street, k: number) => { const n = st.end[k].next; return n && n.end !== k && half(n.st) ? n.st : undefined; };
  const seen = new Set<Street>(), out: Street[][] = [];
  for (const st of streets) {
    if (!half(st) || seen.has(st)) continue;
    let head = st;
    const back = new Set([st]);
    for (let b = on(head, 0); b && !back.has(b); b = on(head, 0)) { back.add(b); head = b; }
    const c: Street[] = [];
    for (let q: Street | undefined = head; q && !seen.has(q); q = on(q, 1)) { seen.add(q); c.push(q); }
    out.push(c);
  }
  return out;
}

const bare = (sd: Side) => sd.curb && !sd.walk && !sd.verge;
const lo = (st: Street) => st.end[0].trim, hi = (st: Street) => st.e.line.len - st.end[1].trim;

function rowAt(L: Layout, T: Twins, st: Street, s: number, d: number): MedianRow | null {
  const t = T.at(st, s, SWELL);
  if (!t || !bare(st.side[0]) || !bare(t.o.side[0]) || t.os < lo(t.o) - 0.01 || t.os > hi(t.o) + 0.01) return null;
  const p = st.e.line.pt(s, -hwAt(st, s)), q = t.o.e.line.pt(t.os, -hwAt(t.o, t.os));
  const zn = L.zones.at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
  if (zn?.patch || zn?.water) return null;
  return { st, s, o: t.o, os: t.os, p, q, gap: t.gap, d };
}

function noseRing(rows: MedianRow[], n: number): { ring: XZ[]; corners: Corner[] } | null {
  const r = n ? rows[rows.length - 1] : rows[0], inner = rows[n ? Math.max(0, rows.length - 3) : Math.min(rows.length - 1, 2)];
  const k = n ? 1 : 0, j = r.st.end[k].junction;
  if (!j || j.y !== undefined || Math.abs(r.s - (k ? hi(r.st) : lo(r.st))) > 3) return null;
  const ox = r.p[0] - inner.p[0], oz = r.p[1] - inner.p[1], ol = Math.hypot(ox, oz) || 1;
  const jo = r.o.end[1 - k].junction;
  if (!jo || jo.y !== undefined) return null;
  const from = (st: Street, at: XZ, corners: Corner[]) => {
    for (const c of corners) {
      if ((c.a.st !== st && c.b.st !== st) || !bare(c.sa) || !bare(c.sb) || c.line.len > 14) continue;
      const pts = dist(c.pts[0], at) < dist(c.pts[c.pts.length - 1], at) ? c.pts : [...c.pts].reverse();
      if (dist(pts[0], at) < 3.5 && (Math.abs((pts[0][0] - at[0]) * oz - (pts[0][1] - at[1]) * ox) / ol) < 0.6) return { c, pts };
    }
  };
  const A = from(r.st, r.p, j.corners), B = from(r.o, r.q, jo.corners);
  if (!A || !B) return null;
  if (A.c === B.c) return { ring: [r.p, ...A.pts, r.q], corners: [A.c] };
  const ta = A.pts[A.pts.length - 1], tb = B.pts[B.pts.length - 1];
  if (dist(ta, tb) > 1.2 || ((ta[0] - r.p[0]) * ox + (ta[1] - r.p[1]) * oz) / ol < 0.5) return null;
  return { ring: [r.p, ...A.pts, ...[...B.pts].reverse(), r.q], corners: [A.c, B.c] };
}

function setOpen(st: Street, a: number, b: number, open: boolean) {
  if (b - a < 0.01) return;
  if (a < lo(st) + 0.3) a = lo(st) - 0.1;
  if (b > hi(st) - 0.3) b = hi(st) + 0.1;
  const old = st.shared?.[0] ?? [], out: [number, number][] = [];
  for (const [x, y] of old) {
    if (y <= a || x >= b) { out.push([x, y]); continue; }
    if (x < a) out.push([x, a]);
    if (y > b) out.push([b, y]);
  }
  if (open) out.push([a, b]);
  out.sort((u, v) => u[0] - v[0]);
  const merged: [number, number][] = [];
  for (const r of out) { const l = merged[merged.length - 1]; if (l && r[0] - l[1] < 0.05) l[1] = Math.max(l[1], r[1]); else merged.push([r[0], r[1]]); }
  if (merged.length || st.shared) (st.shared ??= [[], []])[0] = merged;
}

function span(rows: MedianRow[], key: (r: MedianRow) => [Street, number]) {
  const m = new Map<Street, [number, number]>();
  for (const r of rows) { const [st, s] = key(r), v = m.get(st); if (v) { v[0] = Math.min(v[0], s); v[1] = Math.max(v[1], s); } else m.set(st, [s, s]); }
  return m;
}

export function planMedians(L: Layout, props: Prop[]) {
  const T = new Twins(L.g, L.streets);
  let standing: Grid<Prop> | undefined;
  const held = (rows: MedianRow[], only?: RegExp) => {
    if (!standing) {
      standing = new Grid<Prop>(16);
      for (const o of props) if (o?.at && !/crossing|crosswalk|manhole|drain|inlet|signal$|stop_sign|parking_entrance/.test(o.kind)) standing.add(o, o.at[0], o.at[1]);
    }
    const G = standing;
    return rows.some((r) => {
      if (r.gap < 0.3) return false;
      const x = (r.p[0] + r.q[0]) / 2, z = (r.p[1] + r.q[1]) / 2;
      return G.some(x, z, 2, (o) => (!only || only.test(o.kind)) && Math.hypot(o.at![0] - x, o.at![1] - z) < Math.max(0.6, r.gap / 2 + 0.2));
    });
  };
  const claimed = new Map<Street, [number, number][]>();
  const taken = (r: MedianRow) => !!claimed.get(r.st)?.some(([a, b]) => r.s > a - 0.5 && r.s < b + 0.5) || !!claimed.get(r.o)?.some(([a, b]) => r.os > a - 0.5 && r.os < b + 0.5);

  const noseOf = (rows: MedianRow[], n: number) => {
    const r = n ? rows[rows.length - 1] : rows[0];
    for (const k of [0, 1]) {
      const j = r.st.end[k].junction;
      if (!j || Math.abs(r.s - (k ? hi(r.st) : lo(r.st))) > 1.5) continue;
      const c = j.corners.find((c) => (c.a.st === r.st && c.b.st === r.o) || (c.b.st === r.st && c.a.st === r.o));
      if (c) return { c, k };
    }
  };
  const closed = (rows: MedianRow[], n: number) => (n ? rows[rows.length - 1] : rows[0]).gap < 0.15 || !!noseOf(rows, n);

  const settle = (rows: MedianRow[], raised: boolean, joined: [boolean, boolean]) => {
    const M: Median = { rows, raised, joined, noses: [null, null] };
    if (raised) for (const n of [0, 1]) {
      const nose = joined[n] ? null : noseRing(rows, n);
      if (nose) { M.noses[n] = nose.ring; for (const c of nose.corners) (L.medians ??= new Medians()).rims.add(c); }
    }
    (L.medians ??= new Medians()).add(M);
    for (const key of [(r: MedianRow): [Street, number] => [r.st, r.s], (r: MedianRow): [Street, number] => [r.o, r.os]]) {
      for (const [st, [a, b]] of span(rows, key)) {
        setOpen(st, a, b, !raised);
        (claimed.get(st) ?? claimed.set(st, []).get(st)!).push([a, b]);
      }
    }
    if (raised) return;
    for (const [n, r] of [rows[0], rows[rows.length - 1]].entries()) {
      const nose = joined[n] ? undefined : noseOf(rows, n);
      if (!nose) continue;
      const { c, k } = nose;
      c.sa = c.sb = NONE;
      if (c.line.len < 20) M.noses[n] = c.pts;
      const far = k ? lo(r.o) : hi(r.o);
      if (Math.abs(far - r.os) < 4) setOpen(r.o, Math.min(far, r.os), Math.max(far, r.os), true);
    }
  };

  const finish = (all: MedianRow[]) => {
    let a = 0, b = all.length - 1;
    while (a < b && all[a].gap < 0.02) a++;
    while (b > a && all[b].gap < 0.02) b--;
    const rows = all.slice(a, b + 1);
    if (rows.length < 2) return;
    const len = rows[rows.length - 1].d - rows[0].d, gaps = rows.map((r) => r.gap).sort((a, b) => a - b), mid = gaps[gaps.length >> 1];
    if (len < SHORTEST || mid > NARROW || gaps[gaps.length - 1] < 0.15 || rows.some(taken)) return;
    if (held(rows, /tree|hedge|planter/)) return;
    const widest = gaps[gaps.length - 1];
    const paintable = widest < SLIM + 0.1 && closed(rows, 0) && closed(rows, 1) && !held(rows);
    if (mid < SLIM && paintable) return settle(rows, false, [false, false]);
    const opens = (r: MedianRow) => r.gap > NARROW - 0.1 && r.s > lo(r.st) + 3 && r.s < hi(r.st) - 3;
    if (widest > NARROW + 0.1 || opens(rows[0]) || opens(rows[rows.length - 1])) return;
    let i = 0, k = rows.length - 1;
    const fits = (r: MedianRow) => r.gap >= TIP;
    while (i < k && !fits(rows[i])) i++;
    while (k > i && !fits(rows[k])) k--;
    if (rows[k].d - rows[i].d < 6) { if (paintable) settle(rows, false, [false, false]); return; }
    if (rows.slice(i, k + 1).some((r) => r.gap < 0.5)) return;
    const head = i > 0 && closed(rows, 0), tail = k < rows.length - 1 && closed(rows, 1);
    if (head) settle(rows.slice(0, i + 1), false, [false, true]);
    settle(rows.slice(i, k + 1), true, [head, tail]);
    if (tail) settle(rows.slice(k), false, [true, false]);
  };

  for (const c of chains(L.streets)) {
    let run: MedianRow[] = [], d0 = 0;
    const flush = () => { finish(run); run = []; };
    for (const st of c) {
      const a = lo(st), b = hi(st);
      if (b - a >= 0.2 && bare(st.side[0])) {
        let any = false;
        if (T.of(st).length) for (let s = a; s <= b + 9 && !any; s += 10) any = !!T.at(st, Math.min(s, b), SWELL + 1);
        if (!any) flush();
        else {
          const n = Math.max(1, Math.ceil((b - a) / STEP));
          for (let i = 0; i <= n; i++) {
            const s = lerp(a, b, i / n), r = rowAt(L, T, st, clamp(s, a + 0.01, b - 0.01), d0 + s);
            if (!r) { flush(); continue; }
            r.s = s;
            const last = run[run.length - 1];
            if (last && (Math.abs(r.gap - last.gap) > 0.5 || r.d - last.d > 2)) flush();
            run.push(r);
          }
        }
      }
      d0 += st.e.line.len;
    }
    flush();
  }
}

export class Medians {
  list: Median[] = [];
  private grid = new Grid<[Median, number]>(16);
  private by = new Map<Street, Median[]>();
  private caps = new Map<Street, [number, number][]>();
  rims = new Set<Corner>();
  private tips = new Grid<[MedianRow, XZ[]]>(16);
  private hit: Band = { st: undefined as unknown as Street, s: 0, h: 0, key: '' };

  add(M: Median) {
    this.list.push(M);
    for (let i = 0; i < M.rows.length - 1; i++) {
      const A = M.rows[i], B = M.rows[i + 1];
      (this.by.get(A.st) ?? this.by.set(A.st, []).get(A.st)!).includes(M) || this.by.get(A.st)!.push(M);
      const xs = [A.p[0], A.q[0], B.p[0], B.q[0]], zs = [A.p[1], A.q[1], B.p[1], B.q[1]];
      this.grid.add([M, i], Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs));
    }
    if (M.raised) for (const n of [0, 1]) {
      const ring = M.noses[n];
      if (ring) { const b = bbox(ring); this.tips.add([M.rows[n ? M.rows.length - 1 : 0], ring], b.minX, b.minZ, b.maxX, b.maxZ); }
    }
    if (M.raised) for (const key of [(r: MedianRow): [Street, number] => [r.st, r.s], (r: MedianRow): [Street, number] => [r.o, r.os]])
      for (const [st, r] of span(M.rows, key)) (this.caps.get(st) ?? this.caps.set(st, []).get(st)!).push(r);
  }
  of(st: Street): readonly Median[] { return this.by.get(st) ?? []; }
  capped(st: Street): readonly [number, number][] | undefined { return this.caps.get(st); }
  isCapped(st: Street, s: number) { return !!this.caps.get(st)?.some(([a, b]) => s > a - 0.05 && s < b + 0.05); }

  at(L: Layout, x: number, z: number, raised = true): Band | null {
    const cs = this.grid.at(x, z);
    for (let n = 0; n < cs.length; n++) {
      const [M, i] = cs[n], A = M.rows[i], B = M.rows[i + 1];
      const ax = B.p[0] - A.p[0], az = B.p[1] - A.p[1], l2 = ax * ax + az * az;
      if (l2 < 1e-6) continue;
      const t = ((x - A.p[0]) * ax + (z - A.p[1]) * az) / l2;
      if (t < -0.02 || t > 1.02) continue;
      const u = clamp(t, 0, 1), px = lerp(A.p[0], B.p[0], u), pz = lerp(A.p[1], B.p[1], u), cx = lerp(A.q[0], B.q[0], u) - px, cz = lerp(A.q[1], B.q[1], u) - pz;
      const w = ((x - px) * cx + (z - pz) * cz) / (cx * cx + cz * cz || 1e-9);
      if (w < 0 || w > 1) continue;
      if (!M.raised && raised) continue;
      const H = this.hit;
      H.st = A.st; H.s = A.st === B.st ? lerp(A.s, B.s, u) : A.s;
      H.h = M.raised ? Math.max(1e-3, CURB_H * (1 - L.cutAt(A.st, H.s, 0))) : 0; H.key = M.raised ? 'concrete' : A.st.s.key;
      return H;
    }
    const tips = this.tips.at(x, z);
    for (let n = 0; n < tips.length; n++) {
      const [r, ring] = tips[n];
      if (!inRing(ring, x, z)) continue;
      const H = this.hit;
      H.st = r.st; H.s = r.s; H.h = Math.max(1e-3, CURB_H * (1 - L.cutAt(r.st, r.s, 0))); H.key = 'concrete';
      return H;
    }
    return null;
  }
}

export function medianPatches(M: Medians): Patch[] {
  const out: Patch[] = [];
  for (const m of M.list) if (m.raised) for (const ring of m.noses) if (ring) out.push({ id: `median:${out.length}`, polygon: [ring], clear: true, trees: true, border: 0, order: 0 });
  for (const m of M.list) for (let i = 0; i < m.rows.length - 1; i += 20) {
    const R = m.rows.slice(i, i + 21).filter((_, k, l) => k % 4 === 0 || k === l.length - 1);
    const grow = (r: MedianRow, f: number): XZ => [lerp(r.p[0], r.q[0], f), lerp(r.p[1], r.q[1], f)];
    out.push({ id: `median:${out.length}`, polygon: [[...R.map((r) => grow(r, -0.2)), ...R.map((r) => grow(r, 1.2)).reverse()]], clear: true, trees: true, border: 0, order: 0 });
  }
  return out;
}
