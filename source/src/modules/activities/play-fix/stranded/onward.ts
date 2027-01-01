import type { XZ } from '../../../../core/data.ts';
import { dist, Path, type RoadGraph } from '../../graph.ts';
import { fwd } from '../../packs/encounters/layout.ts';

interface Edge { a: number; b: number; at: XZ; along: number; len: number; off: number; dot: number }

const CELL = 50;
const grids = new WeakMap<RoadGraph, Map<number, number[]>>();
const cell = (x: number, z: number) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;

function gridOf(g: RoadGraph) {
  let grid = grids.get(g);
  if (grid) return grid;
  grids.set(g, (grid = new Map()));
  const N = g.nodes;
  for (let a = 0; a < N.length; a++) for (const e of N[a].edges) {
    const A = N[a].at, B = N[e.to].at, n = Math.ceil(dist(A, B) / (CELL / 2)) || 1;
    let last = -1;
    for (let i = 0; i <= n; i++) {
      const c = cell(A[0] + ((B[0] - A[0]) * i) / n, A[1] + ((B[1] - A[1]) * i) / n);
      if (c === last) continue;
      last = c;
      const l = grid.get(c);
      if (l) l.push(a, e.to); else grid.set(c, [a, e.to]);
    }
  }
  return grid;
}

function edgeAt(g: RoadGraph, p: XZ, dir?: XZ): Edge | null {
  if (g.empty) return null;
  const grid = gridOf(g), c0 = cell(p[0], p[1]);
  let best: Edge | null = null, low = Infinity;
  for (const dx of [-8192, 0, 8192]) for (const dz of [-1, 0, 1]) {
    const list = grid.get(c0 + dx + dz);
    if (!list) continue;
    for (let i = 0; i < list.length; i += 2) {
      const a = list[i], b = list[i + 1], A = g.nodes[a].at, B = g.nodes[b].at, l = dist(A, B);
      if (l < 0.01) continue;
      const ux = (B[0] - A[0]) / l, uz = (B[1] - A[1]) / l, t = Math.min(l, Math.max(0, (p[0] - A[0]) * ux + (p[1] - A[1]) * uz));
      const at: XZ = [A[0] + ux * t, A[1] + uz * t], off = dist(at, p), dot = dir ? ux * dir[0] + uz * dir[1] : 1;
      const score = off + (1 - dot) * 6;
      if (score < low) { low = score; best = { a, b, at, along: t, len: l, off, dot }; }
    }
  }
  return best;
}

export interface Onward {
  length(p: XZ): number;
  way(p: XZ): Path | null;
  between(lo: number, hi: number): { at: XZ; len: number; dir: XZ }[];
}

const SWING = 45;

interface Leg { a: number; b: number; len: number; dir: XZ; prev: Leg | null }

const unit = (A: XZ, B: XZ): XZ => { const l = dist(A, B) || 1; return [(B[0] - A[0]) / l, (B[1] - A[1]) / l]; };

function turnsRound(leg: Leg, dir: XZ, at: number) {
  for (let q: Leg | null = leg; q && at - q.len < SWING; q = q.prev) if (q.dir[0] * dir[0] + q.dir[1] * dir[1] < -0.7) return true;
  return false;
}

export function onward(g: RoadGraph, from: XZ, yaw: number, limit = 600): Onward | null {
  const s = edgeAt(g, from, fwd(yaw));
  if (!s || s.off > 25) return null;
  const N = g.nodes, legs = new Map<number, Leg>();
  const first: Leg = { a: s.a, b: s.b, len: s.len - s.along, dir: unit(N[s.a].at, N[s.b].at), prev: null };
  legs.set(s.b, first);
  const open: Leg[] = [first], done = new Set<number>();
  while (open.length) {
    let i = 0;
    for (let j = 1; j < open.length; j++) if (open[j].len < open[i].len) i = j;
    const leg = open[i]; open[i] = open[open.length - 1]; open.pop();
    if (done.has(leg.b)) continue;
    done.add(leg.b);
    for (const e of N[leg.b].edges) {
      const len = leg.len + e.len;
      if (e.to === leg.a || done.has(e.to) || leg.len > limit || len >= (legs.get(e.to)?.len ?? Infinity)) continue;
      const dir = unit(N[leg.b].at, N[e.to].at);
      if (turnsRound(leg, dir, leg.len)) continue;
      const next: Leg = { a: leg.b, b: e.to, len, dir, prev: leg };
      legs.set(e.to, next); open.push(next);
    }
  }
  const ends = new Map<string, { len: number; leg: Leg | null; at: XZ }>();
  const find = (p: XZ) => {
    const k = `${p[0]},${p[1]}`, had = ends.get(k);
    if (had) return had;
    const e = edgeAt(g, p), r = { len: Infinity, leg: null as Leg | null, at: e?.at ?? p };
    if (e && e.off < 25) {
      if (e.a === s.a && e.b === s.b && e.along >= s.along) r.len = e.along - s.along;
      else {
        const tryFrom = (a: number, b: number, d: number) => {
          const leg = legs.get(a);
          if (!leg || leg.a === b || leg.len + d >= r.len || turnsRound(leg, unit(N[a].at, N[b].at), leg.len)) return;
          r.len = leg.len + d; r.leg = leg;
        };
        tryFrom(e.a, e.b, e.along);
        if (N[e.b].edges.some((q) => q.to === e.a)) tryFrom(e.b, e.a, e.len - e.along);
      }
    }
    ends.set(k, r);
    return r;
  };
  return {
    length: (p) => find(p).len,
    way(p) {
      const r = find(p);
      if (!Number.isFinite(r.len)) return null;
      const mid: XZ[] = [];
      for (let q = r.leg; q; q = q.prev) mid.unshift(N[q.b].at);
      const pts = [s.at, ...mid, r.at].filter((q, i, all) => !i || dist(q, all[i - 1]) > 0.5);
      return pts.length > 1 ? new Path(pts.map((at) => ({ at, width: 6 }))) : null;
    },
    between(lo, hi) {
      const out: { at: XZ; len: number; dir: XZ }[] = [];
      for (const leg of legs.values()) {
        const A = N[leg.a].at, l = dist(A, N[leg.b].at), start = leg.len - l;
        for (let d = Math.max(lo, start + 6, 10); d <= Math.min(hi, leg.len - 6); d += 15) out.push({ at: [A[0] + leg.dir[0] * (d - start), A[1] + leg.dir[1] * (d - start)], len: d, dir: leg.dir });
      }
      return out;
    },
  };
}

export function driveOff(g: RoadGraph, from: XZ, yaw: number, rng: () => number, ok: (p: XZ) => boolean = () => true, len = 250): XZ | null {
  const o = onward(g, from, yaw, len + 40);
  if (!o) return null;
  const F = fwd(yaw);
  const all = o.between(60, len + 30).map((q) => {
    const d = dist(from, q.at) || 1, ahead = ((q.at[0] - from[0]) * F[0] + (q.at[1] - from[1]) * F[1]) / d;
    return { at: q.at, cost: Math.abs(q.len - len) / len * 3 - (d / q.len) * 1.5 - ahead * 0.5 + rng() * 0.4 };
  }).sort((m, n) => m.cost - n.cost);
  return (all.find((q) => ok(q.at)) ?? all[0])?.at ?? null;
}
