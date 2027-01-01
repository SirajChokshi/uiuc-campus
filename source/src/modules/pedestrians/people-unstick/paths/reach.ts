import type { Corridor } from '../../corridor.ts';
import type { WEdge, WNode } from '../../network.ts';
import type { Sim } from '../../sim.ts';

export const SCRAP = 45;
const HOLDS = 8;
export const STUB = 40;

export const endOf = (e: WEdge, dir: number): WNode => (dir > 0 ? e.b : e.a);
export const other = (e: WEdge, n: WNode): WNode => (e.a === n ? e.b : e.a);
export const dirFrom = (e: WEdge, n: WNode) => (e.a === n ? 1 : -1);
export const rawOf = (e: WEdge, dir: number, s: number) => (dir > 0 ? s : e.len - s);

export function short(e: WEdge, n: WNode) {
  const c = e.corridor;
  if (!c || (e.clipped && !c.barred)) return 0;
  return Math.max(0, n === e.b ? e.len - c.to : c.from);
}

export const passable = (e: WEdge) => !e.corridor?.closed && !e.corridor?.cutOff;

export const reaches = (e: WEdge, n: WNode) => !e.corridor?.closed && short(e, n) <= 0;

interface Verdict { c: Corridor | undefined; at: number; scrap: Set<WEdge> | null }
interface Ahead { c: Corridor | undefined; at: number; run: number; cut: boolean }

export class Reach {
  private sim: Sim;
  private scraps = new WeakMap<WEdge, Verdict>();
  private ahead = new WeakMap<WEdge, [Ahead?, Ahead?]>();

  constructor(sim: Sim) { this.sim = sim; }
  reset() { this.scraps = new WeakMap(); this.ahead = new WeakMap(); }

  opens(e: WEdge, c: WEdge, n: WNode) {
    return c !== e && reaches(e, n) && reaches(c, n) && this.sim.footing.joins(e, c, n);
  }

  ways(e: WEdge, n: WNode) {
    const out: WEdge[] = [];
    for (const c of n.edges) if (this.opens(e, c, n)) out.push(c);
    return out;
  }

  scrap(e: WEdge): Set<WEdge> | null {
    const now = this.sim.time, had = this.scraps.get(e);
    if (had && had.c === e.corridor && now >= had.at && now - had.at < HOLDS) return had.scrap;
    const seen = new Set<WEdge>([e]);
    let scrap: Set<WEdge> | null = seen;
    if (!e.corridor?.closed) {
      let len = e.len;
      const todo: [WEdge, WNode][] = [[e, e.a], [e, e.b]];
      while (todo.length && len < SCRAP) {
        const [f, n] = todo.pop()!;
        for (const c of n.edges) {
          if (seen.has(c) || !this.opens(f, c, n)) continue;
          seen.add(c); len += c.len;
          if (len >= SCRAP) break;
          todo.push([c, other(c, n)]);
        }
      }
      if (len >= SCRAP) scrap = null;
    }
    for (const f of seen) this.scraps.set(f, { c: f.corridor, at: now, scrap });
    return scrap;
  }

  run(e: WEdge, n: WNode): { run: number; cut: boolean } {
    const k = e.a === n ? 0 : 1, now = this.sim.time;
    let pair = this.ahead.get(e);
    const had = pair?.[k];
    if (had && had.c === e.corridor && now >= had.at && now - had.at < HOLDS) return had;
    const v: Ahead = { c: e.corridor, at: now, run: 0, cut: false };
    const seen = new Set<WEdge>([e]);
    v.run = this.follow(e, n, STUB, seen, v, 0);
    if (!pair) this.ahead.set(e, (pair = []));
    pair[k] = v;
    return v;
  }

  private follow(e: WEdge, n: WNode, left: number, seen: Set<WEdge>, v: Ahead, depth: number): number {
    const m = other(e, n), gone = e.len - short(e, m);
    if (gone >= left || depth > 12) return Infinity;
    if (short(e, m) > 0) { v.cut = true; return gone; }
    let best = 0;
    for (const c of m.edges) {
      if (c === e) continue;
      if (!this.opens(e, c, m)) { v.cut = true; continue; }
      if (seen.has(c)) return Infinity;
      seen.add(c);
      best = Math.max(best, this.follow(c, m, left - gone, seen, v, depth + 1));
      if (best === Infinity) return Infinity;
    }
    return gone + best;
  }
}
