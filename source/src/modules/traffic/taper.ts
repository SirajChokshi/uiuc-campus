import type { Edge, Lane, Move } from './graph.ts';
import { clamp, Path, sample } from './path.ts';

const P = sample(), Q = sample();
const SLOPE = 0.16;

export function align(from: Edge, to: Edge): number {
  const a = from.lanes.length, b = to.lanes.length;
  if (a === b) return 0;
  const n = from.to;
  from.lanes[0].path.at(from.lanes[0].len, P); to.lanes[0].path.at(0, Q);
  const pa = (P.z - n.z) * from.inX - (P.x - n.x) * from.inZ, qb = (Q.z - n.z) * to.outX - (Q.x - n.x) * to.outZ;
  let best = 0, cost = Infinity;
  for (let k = Math.min(0, b - a); k <= Math.max(0, b - a); k++) {
    let c = 0;
    for (let i = Math.max(0, -k); i < a && i + k < b; i++)
      c += Math.abs(pa + (from.lanes[i].lat - from.lanes[0].lat) - (qb + to.lanes[i + k].lat - to.lanes[0].lat));
    c += Math.abs(k - (a === 1 || to.oneway !== from.oneway ? b - a : 0)) * 0.3;
    if (c < cost - 1e-6) { cost = c; best = k; }
  }
  return best;
}

export const onto = (l: Lane, to: Edge, k: number) => to.lanes[clamp(l.index + k, 0, to.lanes.length - 1)];

const heading = (e: Edge, m: Move) => Math.abs(m.angle) - (m.to.road.name && m.to.road.name === e.road.name ? 0.15 : 0) - ((m.to.cls & e.cls) === e.cls ? 0.3 : 0) - m.to.rank * 0.02;

function onward(e: Edge): Edge | null {
  let best: Move | null = null, c = Infinity;
  for (const m of e.moves) if (m.turn === 'straight' && m.to.lanes.length && m.to !== e) { const h = heading(e, m); if (h < c) { c = h; best = m; } }
  return best?.to ?? null;
}

interface Strand { next: Lane | null; prev: Lane | null; into: Lane | null; off: Float32Array | null }

export function taper(edges: Edge[]) {
  const S = new Map<Lane, Strand>();
  const st = (l: Lane) => { let s = S.get(l); if (!s) S.set(l, (s = { next: null, prev: null, into: null, off: null })); return s; };
  const second: Lane[] = [];
  const pred = new Map<Edge, Edge>(), fwd = new Map<Edge, Edge>();
  for (const e of edges) {
    if (!e.lanes.length) continue;
    const f = onward(e);
    if (!f) continue;
    fwd.set(e, f);
    const o = pred.get(f);
    const cost = (q: Edge) => heading(q, q.moves.find((m) => m.to === f)!) - q.rank * 0.1;
    if (!o || cost(e) < cost(o)) pred.set(f, e);
  }
  for (const [e, f] of fwd) {
    if (pred.get(f) !== e) continue;
    const k = e.moves.find((m) => m.to === f)!.shift;
    const through = !e.to.junction || e.to.minor;
    for (const l of e.lanes) {
      const d = onto(l, f, k), i = l.index + k;
      if (f.lanes[i] === d) { st(l).next = d; st(d).prev = l; if (through) d.back = l; } else { st(l).into = d; second.push(l); }
    }
  }
  for (const e of edges) for (const m of e.moves) if (m.turn === 'straight' && m.to.lanes.length && e.lanes.length > m.to.lanes.length && !e.lanes.some((l) => l.turns))
    for (const l of e.lanes) (onto(l, m.to, m.shift).feeders ??= []).push(l);

  const measure = (a: Lane, b: Lane) => {
    a.path.at(a.len, P); b.path.at(0, Q);
    let mx = P.dx + Q.dx, mz = P.dz + Q.dz; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const rx = Q.x - P.x, rz = Q.z - P.z;
    return { gap: Math.max(0, rx * mx + rz * mz), jump: rz * mx - rx * mz };
  };
  const major = (l: Lane) => l.edge.to.junction && !l.edge.to.minor;
  const STEP = 2;
  const add = (l: Lane, s0: number, s1: number, f: (u: number) => number) => {
    const s = st(l);
    s.off ??= new Float32Array(Math.ceil(l.len / STEP) + 1);
    for (let i = 0; i < s.off.length; i++) { const u = (i / (s.off.length - 1)) * l.len; if (u >= s0 - 0.01 && u <= s1 + 0.01) s.off[i] += f(u); }
  };
  const ease = (t: number) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const spread = (l: Lane, dir: 1 | -1, span: number, c: number) => {
    let done = 0, cur: Lane | null = l;
    while (cur && done < span) {
      const len = cur.len, d0 = done;
      if (dir > 0) add(cur, 0, Math.min(len, span - d0), (u) => c * (1 - ease((d0 + u) / span)));
      else add(cur, Math.max(0, len - (span - d0)), len, (u) => c * (1 - ease((d0 + len - u) / span)));
      done += len;
      cur = dir > 0 ? st(cur).next : st(cur).prev;
    }
  };

  const jobs: [Lane, Lane, number][] = [];
  const frozen = new Set<Lane>();
  for (const [l, s] of S) if (s.next) {
    const { gap, jump } = measure(l, s.next);
    const free = gap * (major(l) ? 0.2 : SLOPE), rest = Math.abs(jump) - free;
    if (gap > 12 || (major(l) && gap > 4)) frozen.add(l);
    if (rest > 0.05 && Math.abs(jump) < 8) jobs.push([l, s.next, Math.sign(jump) * rest]);
  }
  const room = (l: Lane, dir: 1 | -1) => { let d = 0, cur: Lane | null = l; while (cur && d < 45) { d += cur.len; const q: Lane | null = dir > 0 ? st(cur).next : st(cur).prev; if (q && frozen.has(dir > 0 ? cur : q)) break; cur = q; } return Math.min(d, 45); };
  for (const [l, n, r] of jobs) {
    const up = room(l, -1), down = room(n, 1);
    const hold = l.edge.control === 'stop' || l.edge.control === 'signal';
    const share = clamp(up / Math.max(1, up + down), 0.2, 0.8) * (hold ? 0.5 : 1);
    const cu = r * share * (up < 6 ? 0.5 : 1), cd = r - cu;
    spread(l, -1, clamp(Math.max(8, (Math.abs(cu) / SLOPE) * 1.6), 3, Math.max(3, up)), cu);
    spread(n, 1, clamp(Math.max(8, (Math.abs(cd) / SLOPE) * 1.6), 3, Math.max(3, down)), -cd);
  }
  for (const l of second) {
    const s = st(l), n = s.into!, { gap, jump } = measure(l, n);
    const r = jump + (st(n).off?.[0] ?? 0);
    if (gap > 8 || Math.abs(r) < 0.3 || Math.abs(r) > 7 || major(l)) continue;
    const span = Math.max(3, Math.min(room(l, -1), Math.max(12, (Math.abs(r) / SLOPE) * 1.5)));
    const c = r * clamp((span * SLOPE) / Math.abs(r), 0.4, 1);
    spread(l, -1, span, c);
    l.converge = span * 0.6;
  }

  for (const [l, s] of S) {
    if (!s.off) continue;
    const b = l.path, N = s.off.length - 1;
    let any = false;
    for (let i = 0; i <= N; i++) if (Math.abs(s.off[i]) > 0.03) { any = true; break; }
    if (!any) continue;
    const at: number[] = Array.from(b.cum);
    for (let i = 1; i < N; i++) if (s.off[i] !== 0 || s.off[i - 1] !== 0 || s.off[i + 1] !== 0) at.push((i / N) * b.len);
    at.sort((p, q) => p - q);
    const pts: number[] = [];
    let last = -1;
    for (const u of at) {
      if (u - last < 0.4 && u < b.len) continue;
      if (u >= b.len && u - last < 0.4 && pts.length > 2) pts.length -= 2;
      last = u;
      const f = (u / b.len) * N, i = Math.min(N - 1, Math.floor(f)), o = s.off[i] + (s.off[i + 1] - s.off[i]) * (f - i);
      b.at(u, P, o);
      pts.push(P.x, P.z);
    }
    l.path = new Path(pts);
  }
}
