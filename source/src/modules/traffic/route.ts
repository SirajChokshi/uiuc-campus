import { loops } from './behavior/slips.ts';
import { BIKE, CAR, type Edge, type Hit, type Lane, type LaneGraph } from './graph.ts';

export interface Route { edges: Edge[]; start: Hit; goal: Hit; cost: number }

class Heap {
  k: number[] = []; v: Edge[] = [];
  push(k: number, v: Edge) {
    let i = this.k.length;
    this.k.push(k); this.v.push(v);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (this.k[p] <= k) break;
      this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p;
    }
    this.k[i] = k; this.v[i] = v;
  }
  pop(): Edge | undefined {
    if (!this.k.length) return;
    const top = this.v[0], k = this.k.pop()!, v = this.v.pop()!, n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1;
        if (c >= n) break;
        if (c + 1 < n && this.k[c + 1] < this.k[c]) c++;
        if (this.k[c] >= k) break;
        this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
      }
      this.k[i] = k; this.v[i] = v;
    }
    return top;
  }
}

let stamp = 0;
const rate = (e: Edge, cls: number) => (cls === BIKE ? (e.lanes.length ? 0.25 : 0.18) : (e.kind === 'service' ? 2.2 : 1) / e.speed);

function perEdge(hits: Hit[], slack: number, pick?: (l: Lane) => number): Hit[] {
  if (!hits.length) return [];
  const best = new Map<Edge, Hit>(), lim = hits[0].dist + slack;
  for (const h of hits) {
    if (h.dist > lim) break;
    const cur = best.get(h.lane.edge);
    if (!cur || (pick && pick(h.lane) < pick(cur.lane))) best.set(h.lane.edge, h);
  }
  return [...best.values()];
}

export function goalHits(g: LaneGraph, x: number, z: number, cls: number, wide = 1, core = false): Hit[] {
  for (const r of [40, 120, 400]) {
    const hits = g.near(x, z, r, cls, (e) => (e.roam & cls) !== 0 || (!core && e.revMoves.length > 0));
    if (hits.length) return perEdge(hits, 14 * wide, (l) => -l.index);
  }
  return [];
}

export function startHits(g: LaneGraph, x: number, z: number, cls: number, wide = 1, core = false): Hit[] {
  for (const r of [30, 100, 300]) {
    const hits = g.near(x, z, r, cls, core ? (e) => (e.roam & cls) !== 0 : undefined);
    if (hits.length) return perEdge(hits, 10 * wide);
  }
  return [];
}

type Cand = Hit & { extra?: number };

export function findRoute(starts: Cand[], goals: Cand[], cls: number, avoid?: Map<Edge, number>): Route | null {
  if (!starts.length || !goals.length) return null;
  stamp++;
  const heap = new Heap(), origin = new Map<Edge, Cand>(), goalOf = new Map(goals.map((h) => [h.lane.edge, h])), done = new Set<Edge>();
  const gx = goals.reduce((a, h) => a + h.lane.edge.to.x, 0) / goals.length, gz = goals.reduce((a, h) => a + h.lane.edge.to.z, 0) / goals.length;
  const hmin = cls === BIKE ? 0.2 : 1 / 20;
  const H = (e: Edge) => Math.max(0, Math.hypot(e.to.x - gx, e.to.z - gz) - 150) * hmin;
  const tail = (h: Cand, e: Edge, s: number) => s * rate(e, cls) + (h.extra ?? 0) + h.dist * 0.6;
  const chain = (e: Edge) => { const out: Edge[] = []; for (let c: Edge | null = e; c; c = c.prev) out.push(c); return out.reverse(); };
  let best: Route | null = null;
  const offer = (cost: number, edges: () => Edge[], goal: Cand) => {
    if (best && cost >= best.cost) return;
    const list = edges();
    best = { cost, edges: list, goal, start: origin.get(list[0])! };
  };
  for (const h of starts) {
    const e = h.lane.edge, base = (h.extra ?? 0) + h.dist * 0.5, goal = goalOf.get(e);
    origin.set(e, h);
    if (goal && goal.s >= h.s - 3) offer(base + tail(goal, e, Math.max(0, goal.s - h.s)), () => [e], goal);
    e.g = base + (h.lane.len - h.s) * rate(e, cls); e.prev = null; e.stamp = stamp;
    heap.push(e.g + H(e), e);
  }
  const cost = () => (best as Route | null)?.cost ?? Infinity;
  for (let e = heap.pop(); e; e = heap.pop()) {
    if (done.has(e)) continue;
    done.add(e);
    if (e.g > cost() + 60) break;
    if (e.g >= cost()) continue;
    const wait = e.control === 'signal' ? 6 : e.control === 'stop' ? 5 : e.control === 'yield' ? 2 : 0;
    for (const m of e.moves) {
      const f = m.to;
      if (!(f.cls & cls)) continue;
      const c = e.g + wait + (m.turn === 'left' ? 4 : m.turn === 'right' ? 2 : m.turn === 'uturn' ? 15 : 0) + (avoid?.get(f) ?? 0) + (cls !== BIKE && loops(m) ? 20 : 0);
      const goal = goalOf.get(f), from: Edge = e;
      if (goal) offer(c + tail(goal, f, goal.s), () => [...chain(from), f], goal);
      const g = c + f.center.len * rate(f, cls);
      if (f.stamp === stamp && (g >= f.g || origin.has(f) || done.has(f))) continue;
      f.g = g; f.prev = e; f.stamp = stamp;
      heap.push(g + H(f), f);
    }
  }
  return best;
}
