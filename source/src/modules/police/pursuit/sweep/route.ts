import type { XZ } from '../../../../core/data.ts';
import type { Heading } from '../../bugenter/comb.ts';
import { dist, edgePoint, Heap, isStreet, type Edge } from '../../nav.ts';
import { drivable, type Patch, type Plan } from './plan.ts';
import { SWEEP } from './tune.ts';

interface Leg { e: Edge; fwd: boolean; s0: number; s1: number }
interface St { n: number; leg: Leg; cost: number; len: number; gain: number; shared: number; stale: number; prev: St | null; last: Patch | null; lastS: number; upto: number }

export interface Drive { over: Patch[]; pts: XZ[]; len: number; end: Heading; covers: Patch[]; dead: boolean;   lead: number }

export interface Want {
  who: object; sector: number; lead: number;
  lanes: boolean;
  others: XZ[];
  wrong: number;
  only?: Patch;
}

export function slice(e: Edge, s0: number, s1: number, out: XZ[]) {
  const put = (p: XZ) => { const q = out[out.length - 1]; if (!q || dist(q[0], q[1], p[0], p[1]) > 0.5) out.push(p); };
  const a = edgePoint(e, s0), b = edgePoint(e, s1);
  put([a.x, a.z]);
  if (s1 >= s0) { for (let i = 0; i < e.pts.length; i++) if (e.cum[i] > s0 && e.cum[i] < s1) put(e.pts[i]); }
  else for (let i = e.pts.length - 1; i >= 0; i--) if (e.cum[i] < s0 && e.cum[i] > s1) put(e.pts[i]);
  put([b.x, b.z]);
}

const mid = (p: Patch) => (p.s0 + p.s1) / 2;
const free = (P: Plan, p: Patch, w: Want) => (w.only ? p === w.only : P.open(p) || (p.by === w.who && p.cleared < 0 && !p.skip));

export function value(P: Plan, p: Patch, w: Want) {
  if (w.only) return p === w.only ? 100 : 0;
  if (!free(P, p, w)) return 0;
  let v = P.worth(p);
  if (w.lead >= 0 && p.lead === w.lead) v *= 1 + 3 * p.pull;
  else if (w.lead === 0) v *= 0.3;
  else if (w.sector >= 0 && p.sector !== w.sector) v *= SWEEP.outside;
  if (!isStreet(p.e!.road)) v *= w.lanes ? 1.4 : 0.3;
  return v * Math.min(1.3, (p.s1 - p.s0) / (P.driving ? 26 : 16));
}

export function choose(P: Plan, h: Heading, w: Want, reach: number, mayTurn: boolean, least = 60): Drive | null {
  const g = P.roads, all: St[] = [], best = new Map<number, number>(), heap = new Heap();
  const push = (e: Edge, fwd: boolean, s0: number, extra: number, prev: St | null) => {
    const s1 = fwd ? e.len : 0, l = Math.abs(s1 - s0), key = e.id * 2 + (fwd ? 1 : 0), base = prev?.len ?? 0;
    let gain = 0, shared = 0, stale = 0, last: Patch | null = null, lastS = 0, upto = 0;
    for (const p of P.onEdge.get(e) ?? []) {
      const m = mid(p);
      if (fwd ? m < s0 : m > s0) continue;
      const run = Math.abs(m - s0), v = value(P, p, w);
      if ((p.by && p.by !== w.who) || (p.via && p.via !== w.who) || (p.gap && P.gapOpen)) shared += p.s1 - p.s0;
      else if (p.cleared >= 0) stale += p.s1 - p.s0;
      if (v > 0 && (w.only || base + run <= reach + 60)) {
        gain += v;
        if (!last || run > upto) { last = p; lastS = m; upto = run; }
      }
    }
    const lane = !isStreet(e.road);
    const cost = (prev?.cost ?? 0) + extra + l * ((P.jams.has(e) ? 20 : 1) * (!fwd && e.road.oneway ? w.wrong : 1) * (lane && !w.lanes ? 1.8 : 1)) + shared * 3 + stale * 1.5;
    if (cost >= (best.get(key) ?? Infinity)) return;
    best.set(key, cost);
    all.push({ n: fwd ? e.b : e.a, leg: { e, fwd, s0, s1 }, cost, len: base + l, gain: (prev?.gain ?? 0) + gain, shared: (prev?.shared ?? 0) + shared + (P.jams.has(e) ? 200 : 0), stale: (prev?.stale ?? 0) + stale, prev, last, lastS, upto: base + upto });
    heap.push(all.length - 1, cost);
  };
  push(h.e, h.fwd, h.s, 0, null);
  if (mayTurn) push(h.e, !h.fwd, h.s, 180, null);
  let top: St | null = null, ts = -Infinity, dead = false, seen = 0;
  while (heap.size && seen++ < 450) {
    const st = all[heap.pop()], { e, fwd } = st.leg;
    if (st.cost > (best.get(e.id * 2 + (fwd ? 1 : 0)) ?? Infinity)) continue;
    const q = edgePoint(e, st.leg.s1), k = fwd ? 1 : -1;
    let ways = 0;
    for (const o of g.nodes[st.n].edges) {
      if (o === e || !drivable(o)) continue;
      const f = o.a === st.n;
      if (!f && o.road.oneway && w.wrong > 4) continue;
      const a = edgePoint(o, f ? 0 : o.len), c = (q.dx * a.dx + q.dz * a.dz) * k * (f ? 1 : -1);
      if (c < -0.6) continue;
      if (isStreet(o.road) || !isStreet(e.road)) ways++;
      if (st.len >= reach) continue;
      if (!isStreet(o.road) && isStreet(e.road) && !w.lanes && !(w.only && !isStreet(w.only.e!.road))) continue;
      let again = false;
      for (let r: St | null = st; r && !again; r = r.prev) again = r.leg.e === o;
      if (!again) push(o, f, f ? 0 : o.len, c < 0.6 ? 12 : 0, st);
    }
    if (!st.last || st.gain <= 0) continue;
    if (w.only) { top = st; dead = true; break; }
    const len = Math.max(st.upto, Math.min(st.len, least));
    if (len < least && ways) continue;
    if (!ways && len < 50) continue;
    let m = ways ? 1 : isStreet(e.road) ? 0.3 : 0.25;
    for (const o of w.others) { const d = dist(o[0], o[1], st.last.x, st.last.z); if (d < 90) m *= 0.4 + (0.6 * d) / 90; }
    const score = (st.gain * m - st.shared / 8 - st.stale / 25) / (len + 120);
    if (score > ts) { ts = score; top = st; dead = !ways; }
  }
  if (!top) return null;
  const legs: Leg[] = [];
  for (let st: St | null = top; st; st = st.prev) legs.push({ ...st.leg });
  legs.reverse();
  const L = legs[legs.length - 1], sg = L.fwd ? 1 : -1, before = top.len - Math.abs(L.s1 - L.s0);
  let run = w.only ? Math.abs(top.lastS - L.s0) : Math.max(Math.abs(top.lastS - L.s0) + 30, least - before);
  const full = Math.abs(L.s1 - L.s0);
  if (!w.only && run > full - 15) run = full; else { run = Math.min(run, full); if (!w.only) dead = false; }
  L.s1 = L.s0 + sg * run;
  const pts: XZ[] = [], covers: Patch[] = [], over: Patch[] = [];
  let len = 0, lead = -1;
  for (const l of legs) {
    slice(l.e, l.s0, l.s1, pts);
    for (const p of P.onEdge.get(l.e) ?? []) {
      const m = mid(p);
      if (m < Math.min(l.s0, l.s1) - 1 || m > Math.max(l.s0, l.s1) + 1) continue;
      over.push(p);
      if (!free(P, p, w)) continue;
      covers.push(p);
      const at = len + Math.abs(m - l.s0);
      if (lead < 0 || at < lead) lead = at;
    }
    len += Math.abs(l.s1 - l.s0);
  }
  if (pts.length < 2 || len < 4) return null;
  return { over, pts, len, end: { e: L.e, s: L.s1, fwd: L.fwd }, covers, dead, lead: Math.max(0, lead) };
}
