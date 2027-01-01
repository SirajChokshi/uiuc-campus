import { Heap } from '../../actors/grid.ts';
import type { Agent } from '../../agent.ts';
import { costAhead } from '../../classchange/ahead.ts';
import { walkEdge, type WEdge, type WNode } from '../../network.ts';
import type { Errand } from '../../reactions/mind.ts';
import { onward, type Field } from '../../reactions/route.ts';
import type { Sim } from '../../sim.ts';
import { dist, type Sample } from '../../util.ts';
import { endOf, other, passable, rawOf, reaches, type Reach } from './reach.ts';

const REACH = 220;
const AGAIN = 10;
const DETOUR = 70;
const BESIDE = 6;

interface Known { plain: Map<WNode, number>; edge: WEdge; s: number; at: number; stamp: number; mended: boolean; forced: boolean }

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

function beyond(e: WEdge, n: WNode, out: { x: number; z: number }) {
  let left = 8;
  for (let i = 0; i < 4 && e.len < left; i++) {
    const m = other(e, n), next = m.edges.find((o) => o !== e && passable(o));
    if (!next) break;
    left -= e.len; e = next; n = m;
  }
  e.line.sample(e.a === n ? Math.min(left, e.len) : Math.max(0, e.len - left), q);
  out.x = q.x; out.z = q.z;
  return out;
}
const A = { x: 0, z: 0 }, B = { x: 0, z: 0 };
function doubles(e: WEdge, c: WEdge, n: WNode) {
  beyond(e, n, A); beyond(c, n, B);
  const ax = A.x - n.x, az = A.z - n.z, bx = B.x - n.x, bz = B.z - n.z;
  return (ax * bx + az * bz) / ((dist(ax, az) * dist(bx, bz)) || 1) > 0.5;
}

const weight = (e: WEdge) => e.len * (e.kind === 'cycle' ? 1.6 : e.kind === 'crossing' ? 1.3 : 1);

export class Errands {
  private sim: Sim;
  private reach: Reach;
  private known = new WeakMap<Field, Known>();
  private shut = new Set<WNode>();
  private stamp = 0;
  private lost = new WeakMap<Agent, number>();
  readonly tally = { rerouted: 0, turned: 0, dropped: 0 };

  constructor(sim: Sim, reach: Reach) { this.sim = sim; this.reach = reach; }

  *survey(x: number, z: number): Generator<void> {
    const shut = new Set<WNode>();
    let seen = 0;
    for (const e of this.sim.net.edgesNear(x, z, 110)) {
      if (!e.corridor) continue;
      if (++seen % 40 === 0) yield;
      for (let i = 0; i < 2; i++) {
        const n = i ? e.b : e.a;
        if (shut.has(n)) continue;
        if (!passable(e) || !reaches(e, n)) { shut.add(n); continue; }
        for (const c of n.edges) if (c !== e && c.corridor && !this.reach.opens(e, c, n)) { shut.add(n); break; }
      }
    }
    let same = shut.size === this.shut.size;
    if (same) for (const n of shut) if (!this.shut.has(n)) { same = false; break; }
    if (!same) { this.shut = shut; this.stamp++; }
  }

  mend(f: Field, door: Errand['door']) {
    const now = this.sim.time;
    let k = this.known.get(f);
    if (k && (k.stamp === this.stamp || (now >= k.at && now - k.at < AGAIN))) return false;
    if (!k) this.known.set(f, (k = { plain: f.cost, edge: f.edge, s: f.s, at: now, stamp: -1, mended: false, forced: false }));
    k.at = now; k.stamp = this.stamp;
    let touched = false;
    for (const n of this.shut) if (k.plain.has(n)) { touched = true; break; }
    if (!touched && !k.mended && !k.forced) return false;
    if (!k.mended) { k.plain = new Map(k.plain); k.mended = true; }
    f.edge = k.edge; f.s = k.s;
    if (!passable(k.edge) || (!reaches(k.edge, k.edge.a) && !reaches(k.edge, k.edge.b))) {
      const h = this.sim.net.nearest(door.ax, door.az, BESIDE, (e) => walkEdge(e) && !!e.corridor && passable(e) && !e.corridor.shut && !this.reach.scrap(e));
      if (h) { f.edge = h.edge; f.s = h.s; }
    }
    const cost = this.spread(f);
    f.cost.clear();
    for (const [n, c] of cost) f.cost.set(n, c);
    this.tally.rerouted++;
    return true;
  }

  private spread(f: Field) {
    const cost = new Map<WNode, number>(), by = new Map<WNode, WEdge>(), nodes: WNode[] = [], heap = new Heap(), done = new Set<WNode>();
    const put = (n: WNode, c: number, e: WEdge) => {
      if (c > REACH || c >= (cost.get(n) ?? Infinity)) return;
      cost.set(n, c); by.set(n, e); heap.push(nodes.push(n) - 1, c);
    };
    if (reaches(f.edge, f.edge.a)) put(f.edge.a, f.s, f.edge);
    if (reaches(f.edge, f.edge.b)) put(f.edge.b, f.edge.len - f.s, f.edge);
    while (heap.size) {
      const n = nodes[heap.pop()];
      if (done.has(n)) continue;
      done.add(n);
      const c = cost.get(n)!, from = by.get(n)!;
      for (const e of n.edges) {
        if (e === from) continue;
        const m = other(e, n);
        if (done.has(m)) continue;
        if ((e.corridor || from.corridor) && (!reaches(e, m) || !this.reach.opens(e, from, n))) continue;
        put(m, c + weight(e), e);
      }
    }
    return cost;
  }

  private cost(f: Field, e: WEdge, c: WEdge, n: WNode) {
    if (!this.reach.opens(e, c, n) || (c !== f.edge && !reaches(c, other(c, n)))) return Infinity;
    return onward(f, n, c);
  }

  private blocked(f: Field, e: WEdge, n: WNode) {
    for (let hop = 0; hop < 6; hop++) {
      if (!reaches(e, n)) return true;
      let next: WEdge | null = null, low = Infinity;
      for (const c of n.edges) { if (c === e) continue; const v = onward(f, n, c); if (v < low) { low = v; next = c; } }
      if (!next) return false;
      if (!this.reach.opens(e, next, n)) return true;
      if (next === f.edge) return false;
      e = next; n = other(e, n);
    }
    return false;
  }

  astray(a: Agent) {
    const t = this.lost.get(a);
    return t !== undefined && this.sim.time >= t && this.sim.time - t < 6;
  }

  guide(a: Agent, err: Errand) {
    const e = a.edge, f = err.field, k = this.known.get(f);
    if (!e || a.goal || a.state !== 'walk') return;
    if (dist(a.position.x - err.door.ax, a.position.z - err.door.az) < 14) this.lost.set(a, this.sim.time);
    if (e === f.edge) {
      if (rawOf(e, a.dir, f.s) < a.s - 3 && this.reach.run(e, endOf(e, -a.dir)).run < Infinity) { this.sim.crowd.living.done(a); this.lost.set(a, this.sim.time); this.tally.dropped++; }
      return;
    }
    if (!k) return;
    const n = endOf(e, a.dir), raw = rawOf(e, a.dir, a.s);
    if (!k.mended && this.blocked(f, e, n)) { k.forced = true; k.stamp = -1; k.at = -Infinity; this.mend(f, err.door); }
    const here = f.cost.get(n) ?? Infinity;
    const ahead = reaches(e, n) ? costAhead(f, e, a.dir, raw) : Infinity;
    const was = (e.len - a.s) + (k.plain.get(n) ?? Infinity);
    const near = dist(a.position.x - err.door.ax, a.position.z - err.door.az) < 12;
    const drop = () => { if (!near) { this.sim.crowd.living.done(a); this.lost.set(a, this.sim.time); this.tally.dropped++; } };
    if (ahead === Infinity || ahead > was + DETOUR) { drop(); return; }
    const r = this.reach.run(e, endOf(e, -a.dir));
    if (r.cut && r.run < Infinity && !near) {
      if (this.sim.time - k.at > 2) { k.forced = true; k.stamp = -1; k.at = -Infinity; this.mend(f, err.door); return; }
      if (this.blocked(f, e, n)) { drop(); return; }
    }
    if (!a.next || e.len - a.s > 6) return;
    let best: WEdge | null = null, low = Infinity, shut = Infinity;
    for (const c of n.edges) {
      if (c === e) continue;
      const v = this.cost(f, e, c, n);
      if (v < low) { low = v; best = c; }
      if (v === Infinity) shut = Math.min(shut, onward(f, n, c));
    }
    if (!best || low > here + 6) { drop(); return; }
    if (a.next === best) return;
    const v = this.cost(f, e, a.next, n);
    if (v === Infinity || (shut <= low && v >= low + 8) || (v > here + 1 && v > low + 2 && doubles(e, a.next, n) && !doubles(e, best, n))) { this.sim.far.reroute(a, best); this.tally.turned++; }
  }
}
