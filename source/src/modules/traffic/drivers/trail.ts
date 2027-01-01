import type { Lane } from '../graph.ts';
import { sample } from '../path.ts';
import { lanesOf, type Nav, type Spot, type Way } from './nav.ts';

const P = sample();

function bridge(nav: Nav, cls: number, a: number, b: number, max: number): number[] | null {
  const find = (i: number, left: number, path: number[]): number[] | null => {
    for (const h of nav.next(i)) {
      if (h.turn === 'uturn' || nav.legs[h.leg].wrong || !nav.usable(h.leg, cls)) continue;
      if (h.leg === b) return path;
      if (path.length < 4 && nav.legs[h.leg].len < left) { const r = find(h.leg, left - nav.legs[h.leg].len, [...path, h.leg]); if (r) return r; }
    }
    return null;
  };
  return find(a, max, []);
}

export class Trail {
  legs: number[] = [];
  lanes = new Map<number, Lane>();
  s = 0;
  astray = false;
  lost = 0;
  private at = 0;
  private stray = 0;

  clear() { this.legs = []; this.lanes.clear(); this.astray = false; this.lost = 0; this.stray = 0; }
  get last() { return this.legs[this.legs.length - 1] ?? -1; }

  see(nav: Nav, cls: number, x: number, z: number, hx: number, hz: number, dt: number) {
    if ((this.at -= dt) > 0 || (hx === 0 && hz === 0)) return;
    this.at = 0.25;
    let best: Spot | null = null, score = Infinity;
    const cur = this.last;
    for (const p of nav.spots(x, z, cls, 14)) {
      const e = nav.legs[p.leg].e;
      if (p.dist > e.width / 2 + 2) continue;
      nav.at(p.leg, p.s, P);
      const dot = P.dx * hx + P.dz * hz;
      if (dot < 0.6) continue;
      const linked = cur < 0 || p.leg === cur || nav.legs[cur].e.moves.some((m) => m.to === e);
      const sc = p.dist + (1 - dot) * 10 + (linked ? 0 : 6);
      if (sc < score) { score = sc; best = p; }
    }
    if (!best) { this.lost += 0.25; return; }
    this.lost = 0;
    this.push(nav, cls, best.leg);
    if (this.last !== best.leg) return;
    this.s = best.s;
    const e = nav.legs[best.leg].e, ls = lanesOf(e, cls);
    this.astray = !!e.rev && ls.length > 0 && best.s > 12 && best.s < e.center.len - 12 && best.lat < ls[0].lat - e.laneW * 0.8;
    if (ls.length > 1 && best.s > 8 && best.s < e.center.len - 4) {
      const had = this.lanes.get(best.leg);
      let l = ls[0];
      for (const q of ls) if (Math.abs(q.lat - best.lat) < Math.abs(l.lat - best.lat)) l = q;
      if (!had || Math.abs(l.lat - best.lat) < e.laneW * 0.3) this.lanes.set(best.leg, l);
    }
  }

  push(nav: Nav, cls: number, leg: number) {
    const cur = this.last;
    if (cur === leg) return;
    const k = this.legs.lastIndexOf(leg);
    if (k >= 0 && k >= this.legs.length - 2 && nav.back(cur) !== leg) return;
    if (k >= 0) { for (const l of this.legs.splice(0, k + 1)) this.lanes.delete(l); }
    if (this.legs.length && !nav.next(cur).some((h) => h.leg === leg)) {
      const mid = bridge(nav, cls, cur, leg, 100);
      if (mid) this.legs.push(...mid); else if (++this.stray > 3) this.clear(); else return;
    }
    this.stray = 0;
    this.legs.push(leg);
    if (this.legs.length > 60) this.lanes.delete(this.legs.shift()!);
  }

  since(nav: Nav, from: Spot): Way | null {
    const k = this.legs.lastIndexOf(from.leg);
    if (k < 0 || (k === this.legs.length - 1 && this.s < from.s - 4)) return null;
    return nav.measure({ legs: this.legs.slice(k), s0: from.s, s1: Math.max(this.s, k === this.legs.length - 1 ? from.s : 0), cost: 0, len: 0 });
  }
}
