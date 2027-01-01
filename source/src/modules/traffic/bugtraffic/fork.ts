import type { Edge, Lane } from '../graph.ts';
import { clamp, Path, sample } from '../path.ts';
import { onto } from '../taper.ts';

const P = sample(), Q = sample();
const REACH = 90, STEP = 2, EASE = 0.15;

interface Side { edges: Edge[]; out: boolean; inner: Path }

function straightOn(e: Edge, back: boolean, into: Map<Edge, Edge[]>): Edge | null {
  const opts = back ? (into.get(e) ?? []).filter((q) => q.oneway) : e.moves.filter((m) => m.turn === 'straight' && m.to.oneway && m.to.lanes.length).map((m) => m.to);
  return opts.length === 1 ? opts[0] : null;
}

function side(first: Edge, stem: Lane, out: boolean, into: Map<Edge, Edge[]>): Side {
  const edges: Edge[] = [];
  let len = 0;
  for (let e: Edge | null = first; e && len < REACH && edges.length < 8 && !edges.includes(e); e = straightOn(e, !out, into)) { edges.push(e); len += e.center.len; }
  stem.path.at(out ? stem.len : 0, P);
  const pts = [P.x, P.z];
  for (const e of edges) {
    const p = e.lanes[0].path.pts, n = p.length / 2;
    for (let i = 0; i < n; i++) { const k = out ? i : n - 1 - i; pts.push(p[2 * k], p[2 * k + 1]); }
  }
  return { edges, out, inner: new Path(pts) };
}

function needs(me: Side, other: Side, gap: number) {
  const rows: { e: Edge; off: Float32Array; d0: number }[] = [];
  for (const e of me.edges) {
    const l = e.lanes[0], n = Math.max(1, Math.ceil(l.len / STEP)), off = new Float32Array(n + 1);
    l.path.at(me.out ? 0 : l.len, P);
    const d0 = me.inner.project(P.x, P.z).s;
    for (let i = 0; i <= n; i++) {
      l.path.at((i / n) * l.len, P);
      const h = other.inner.project(P.x, P.z);
      if (h.s >= other.inner.len - 0.5 || h.dist > 12) continue;
      other.inner.at(h.s, Q);
      if ((P.dx * Q.dx + P.dz * Q.dz) * (me.out ? 1 : -1) < 0.7) continue;
      const left = (Q.x - P.x) * P.dz - (Q.z - P.z) * P.dx;
      off[i] = clamp((gap - left) / 2, 0, 4);
    }
    rows.push({ e, off, d0 });
  }
  const all: { d: number; r: Float32Array; i: number }[] = [];
  for (const { e, off, d0 } of rows) for (let i = 0; i < off.length; i++) {
    const u = (i / (off.length - 1)) * e.lanes[0].len;
    all.push({ d: d0 + (me.out ? u : e.lanes[0].len - u), r: off, i });
  }
  all.sort((a, b) => a.d - b.d);
  const v = all.map((q) => q.r[q.i]);
  for (let k = 1; k < v.length; k++) v[k] = Math.max(v[k], v[k - 1] - EASE * (all[k].d - all[k - 1].d));
  for (let k = v.length - 2; k >= 0; k--) v[k] = Math.max(v[k], v[k + 1] - EASE * (all[k + 1].d - all[k].d));
  all.forEach((q, k) => (q.r[q.i] = v[k]));
  return rows;
}

function shifted(b: Path, off: Float32Array) {
  const n = off.length - 1, at: number[] = Array.from(b.cum);
  for (let i = 1; i < n; i++) if (off[i] || off[i - 1] || off[i + 1]) at.push((i / n) * b.len);
  at.sort((p, q) => p - q);
  const pts: number[] = [];
  for (const u of at) {
    const f = (u / b.len) * n, i = Math.min(n - 1, Math.floor(f));
    b.at(u, P, off[i] + (off[i + 1] - off[i]) * (f - i));
    pts.push(P.x, P.z);
  }
  return new Path(pts);
}

export function partForks(edges: Edge[]) {
  const into = new Map<Edge, Edge[]>();
  for (const e of edges) if (e.lanes.length) for (const m of e.moves) if (m.turn === 'straight' && m.to.lanes.length) {
    const l = into.get(m.to);
    if (l) l.push(e); else into.set(m.to, [e]);
  }
  for (const t of edges) {
    if (t.oneway || !t.rev?.lanes.length || !t.lanes.length) continue;
    const leave = t.moves.filter((m) => m.turn === 'straight' && m.to.oneway && m.to.lanes.length && m.to.rank >= 2);
    const join = (into.get(t.rev) ?? []).filter((q) => q.oneway && q.rank >= 2);
    if (leave.length !== 1 || join.length !== 1) continue;
    const a = leave[0].to, b = join[0], back = b.moves.find((m) => m.to === t.rev)!;
    if (a.outX * b.inX + a.outZ * b.inZ > -0.8 || a.road.name !== b.road.name || a.cls !== b.cls) continue;
    const sa = onto(t.lanes[0], a, leave[0].shift) === a.lanes[0] ? t.lanes[0] : null;
    const sb = b.lanes.find((l) => onto(l, t.rev!, back.shift) === t.rev!.lanes[0]);
    if (!sa || sb !== b.lanes[0]) continue;
    const A = side(a, sa, true, into), B = side(b, t.rev.lanes[0], false, into);
    const gap = Math.min(3.2, Math.max(2.6, sa.lat + t.rev.lanes[0].lat));
    const rows = [...needs(A, B, gap), ...needs(B, A, gap)];
    for (const { e, off } of rows) {
      if (!off.some((o) => o > 0.05)) continue;
      for (const l of e.lanes) l.path = shifted(l.path, off);
      if (e.bike) e.bike.path = shifted(e.bike.path, off);
    }
  }
}
