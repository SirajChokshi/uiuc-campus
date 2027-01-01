
import type { XZ } from '../../../core/data.ts';
import type { Heading } from '../bugenter/comb.ts';
import { dist, edgePoint, isStreet, type Edge } from '../nav.ts';
import { drivable, type Patch, type Plan } from '../pursuit/sweep/plan.ts';
import { slice, type Drive } from '../pursuit/sweep/route.ts';

interface Leg { e: Edge; s0: number; s1: number }
interface Cand { legs: Leg[]; len: number; end: Heading; dead: boolean; turned: boolean }

const LEAST = 60;

function walk(P: Plan, h: Heading, len: number, turned: boolean, fork: number, out: Cand[]) {
  const g = P.roads, legs: Leg[] = [];
  let { e, s, fwd } = h, gone = 0, forks = 0;
  for (let i = 0; i < 60; i++) {
    const rem = fwd ? e.len - s : s, sg = fwd ? 1 : -1;
    if (gone + rem >= len) {
      const to = s + sg * (len - gone);
      legs.push({ e, s0: s, s1: to });
      if (!fork || forks) out.push({ legs, len, end: { e, s: to, fwd }, dead: false, turned });
      return;
    }
    legs.push({ e, s0: s, s1: fwd ? e.len : 0 });
    gone += rem;
    const n = fwd ? e.b : e.a, q = edgePoint(e, fwd ? e.len : 0);
    const ways = g.nodes[n].edges.filter((o) => o !== e && drivable(o) && !legs.some((l) => l.e === o) && !P.jams.has(o)).map((o) => {
      const f = o.a === n, a = edgePoint(o, f ? 0 : o.len);
      return { o, f, c: (q.dx * a.dx + q.dz * a.dz) * sg * (f ? 1 : -1) + (isStreet(o.road) ? 1 : 0) };
    }).filter((w) => w.c > -0.6).sort((a, b) => b.c - a.c);
    const real = ways.filter((w) => isStreet(w.o.road) || !isStreet(e.road)), opts = real.length ? real : ways;
    const pick = opts.length > 1 && forks++ === 0 ? opts[fork] : opts[0];
    if (!pick) {
      if (!fork || forks) out.push({ legs, len: gone, end: { e, s: fwd ? e.len : 0, fwd }, dead: true, turned });
      return;
    }
    e = pick.o; fwd = pick.f; s = fwd ? 0 : e.len;
  }
  const l = legs[legs.length - 1];
  out.push({ legs, len: gone, end: { e: l.e, s: l.s1, fwd: l.s1 >= l.s0 }, dead: true, turned });
}

export function roam(P: Plan, h: Heading, others: XZ[]): Drive | null {
  const cands: Cand[] = [], far = P.driving ? 260 : 160;
  for (const turned of [false, true]) for (const len of [far * 0.6, far]) for (const fork of [0, 1]) walk(P, { ...h, fwd: turned ? !h.fwd : h.fwd }, len, turned, fork, cands);
  let best: Cand | null = null, bs = -Infinity;
  for (const c of cands) {
    if (c.len < LEAST) continue;
    const q = edgePoint(c.end.e, c.end.s);
    if (!P.obs.inBounds(q.x, q.z, 10)) continue;
    let gap = 250;
    for (const o of others) gap = Math.min(gap, dist(o[0], o[1], q.x, q.z));
    const off = dist(q.x, q.z, P.at[0], P.at[1]);
    const ahead = off > 1 ? ((q.x - P.at[0]) * P.dir[0] + (q.z - P.at[1]) * P.dir[1]) / off : 0;
    const sc = gap + ahead * 30 - Math.max(0, off - P.reach) * 0.8 - (c.turned ? 40 : 0) - (c.dead ? 30 : 0) + c.len * 0.1;
    if (sc > bs) { bs = sc; best = c; }
  }
  if (!best) return null;
  const pts: XZ[] = [], over: Patch[] = [], covers: Patch[] = [];
  for (const l of best.legs) {
    slice(l.e, l.s0, l.s1, pts);
    for (const p of P.onEdge.get(l.e) ?? []) {
      const m = (p.s0 + p.s1) / 2;
      if (m < Math.min(l.s0, l.s1) || m > Math.max(l.s0, l.s1)) continue;
      over.push(p);
      if (P.open(p)) covers.push(p);
    }
  }
  return pts.length < 2 ? null : { over, pts, len: best.len, end: best.end, covers, dead: best.dead, lead: 0 };
}
