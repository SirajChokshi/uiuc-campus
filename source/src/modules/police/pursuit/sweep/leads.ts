import type { XZ } from '../../../../core/data.ts';
import { dist, edgePoint, isStreet, Path, type Edge, type RoadGraph } from '../../nav.ts';
import { waysOut, type Field } from '../../people-search/ways.ts';
import type { Lead } from '../api.ts';
import { drivable } from './plan.ts';

export interface Guess { lead: Lead; path: Path }

interface Branch { pts: XZ[]; len: number; score: number; e: Edge; fwd: boolean; turned: boolean; used: Edge[] }

function walk(e: Edge, fwd: boolean, s0: number, s1: number, out: XZ[]) {
  if (fwd) { for (let i = 0; i < e.pts.length; i++) if (e.cum[i] > s0) { if (e.cum[i] >= s1) break; out.push(e.pts[i]); } }
  else for (let i = e.pts.length - 1; i >= 0; i--) if (e.cum[i] < s0) { if (e.cum[i] <= s1) break; out.push(e.pts[i]); }
  const q = edgePoint(e, s1); out.push([q.x, q.z]);
}

function normal(list: { pts: XZ[]; score: number }[]): Guess[] {
  const w = list.map((l) => Math.exp(l.score * 1.6)), sum = w.reduce((a, b) => a + b, 0) || 1;
  return list.map((l, i) => ({ lead: { path: l.pts, weight: (w[i] / sum) * 0.9, at: l.pts[0] }, path: new Path(l.pts) })).sort((a, b) => b.lead.weight - a.lead.weight);
}

export function roadLeads(g: RoadGraph, at: XZ, dir: XZ, trust: number, len: number, count = 4): Guess[] {
  const ok = (e: Edge) => g.comp(e) === g.main && drivable(e);
  const s = g.snap(at[0], at[1], 20, (e) => ok(e) && isStreet(e.road)) ?? g.snap(at[0], at[1], 70, ok);
  if (!s) return [];
  const dot = s.dx * dir[0] + s.dz * dir[1];
  const open: Branch[] = [true, false].map((fwd) => ({ pts: [at, [s.x, s.z]], len: 0, score: (fwd ? dot : -dot) * trust + (!fwd && s.edge.road.oneway ? -0.4 : 0), e: s.edge, fwd, turned: false, used: [s.edge] }));
  const starts = new Map<Branch, number>(open.map((b) => [b, s.s]));
  const done: Branch[] = [];
  let guard = 0;
  while (open.length && guard++ < 200) {
    open.sort((a, b) => b.score - a.score);
    const b = open.shift()!, s0 = starts.get(b) ?? (b.fwd ? 0 : b.e.len), rem = b.fwd ? b.e.len - s0 : s0;
    if (b.len + rem >= len) { walk(b.e, b.fwd, s0, s0 + (b.fwd ? 1 : -1) * (len - b.len), b.pts); b.len = len; done.push(b); if (done.length >= count * 3) break; continue; }
    const end = b.fwd ? b.e.len : 0, q = edgePoint(b.e, end), k = b.fwd ? 1 : -1, n = b.fwd ? b.e.b : b.e.a;
    walk(b.e, b.fwd, s0, end, b.pts); b.len += rem;
    let ways = 0;
    for (const o of g.nodes[n].edges) {
      if (b.used.includes(o) || !drivable(o)) continue;
      const f = o.a === n, a = edgePoint(o, f ? Math.min(8, o.len) : Math.max(0, o.len - 8)), m = f ? 1 : -1;
      const c = (q.dx * a.dx + q.dz * a.dz) * k * m;
      if (c < -0.5) continue;
      ways++;
      const bend = c < 0.6, lane = !isStreet(o.road) && isStreet(b.e.road);
      if (bend && b.turned && b.len < len * 0.6) continue;
      if (lane && (b.turned || o.len < 25)) continue;
      const toward = (a.dx * dir[0] + a.dz * dir[1]) * m;
      const score = b.score - (bend ? 0.7 : 0) - (lane ? 0.9 : 0) - (!f && o.road.oneway ? 0.3 : 0) + (bend ? toward * trust * 0.4 : 0);
      open.push({ pts: b.pts.slice(), len: b.len, score, e: o, fwd: f, turned: b.turned || bend || lane, used: [...b.used, o] });
    }
    if (!ways && b.len > len * 0.4) { b.score -= 0.8; done.push(b); }
  }
  done.sort((a, b) => b.score - a.score);
  const out: Branch[] = [];
  for (const b of done) {
    const e = b.pts[b.pts.length - 1];
    if (out.length < count && !out.some((o) => dist(o.pts[o.pts.length - 1][0], o.pts[o.pts.length - 1][1], e[0], e[1]) < len * 0.35)) out.push(b);
  }
  return normal(out);
}

export function footLeads(F: Field, walks: RoadGraph, roads: RoadGraph, dir: XZ, trust: number, len: number, from: XZ | null, count = 5): Guess[] {
  return normal(waysOut(F, { dir, trust, len, from, favour: (x, z) => (walks.snap(x, z, 4) ? 0.25 : roads.snap(x, z, 8) ? 0.1 : 0) }, count).map((w) => ({ pts: w.route.pts, score: w.score })));
}

export function advance(list: Guess[], gone: number) {
  for (const g of list) { const q = g.path.at(Math.min(gone, g.path.len)); g.lead.at = [q.x, q.z]; }
}
