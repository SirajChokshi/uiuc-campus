import type { Agent } from '../../agent.ts';
import { roomAt } from '../../footing/mend.ts';
import { walkEdge, type WEdge, type WNode } from '../../network.ts';
import { parkedAt } from '../../people-street/wayout.ts';
import { mindOf } from '../../reactions/mind.ts';
import type { Sim } from '../../sim.ts';
import { clamp, dist, segT, type Sample } from '../../util.ts';
import { recoveryOf } from './leave.ts';
import { endOf, other, rawOf, reaches, short, STUB, type Reach } from './reach.ts';

const ROOM = 14;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

interface Run {
  seen: number;
  dash: { goal: NonNullable<Agent['goal']>; e: WEdge; dir: number; until: number } | null;
  tried: Agent['goal'];
  e: WEdge | null; dir: number;
  hops: number;
}
interface Out { e: WEdge; s: number; dir: number; x: number; z: number; score: number }

export class Flight {
  private sim: Sim;
  private reach: Reach;
  private runs = new WeakMap<Agent, Run>();
  private dashing = new Set<Agent>();
  private budget = 0;
  readonly tally = { steered: 0, turned: 0, stopped: 0 };

  constructor(sim: Sim, reach: Reach) { this.sim = sim; this.reach = reach; }
  reset() { this.dashing.clear(); }

  update() {
    this.budget = 2;
    for (const a of this.dashing) {
      const r = this.runs.get(a)!, d = r.dash!;
      if (!a.alive || a.state !== 'flee' || a.goal !== d.goal || a.edge !== d.e) { r.dash = null; this.dashing.delete(a); continue; }
      const gap = dist(d.goal.x - a.position.x, d.goal.z - a.position.z);
      if (gap > 1.8 && this.sim.time < d.until) continue;
      r.dash = null; this.dashing.delete(a);
      if (gap > 3) { this.stop(a, null); continue; }
      const s = d.e.line.project(a.position.x, a.position.z);
      this.sim.crowd.host.setEdge(a, d.e, d.dir, rawOf(d.e, d.dir, s));
      a.stuck = 0; r.e = d.e; r.dir = d.dir;
    }
  }

  private room(e: WEdge, s: number, dir: number) {
    if (e.corridor?.closed) return 0;
    const gone = rawOf(e, dir, s), left = Math.max(0, e.len - gone - short(e, endOf(e, dir)));
    return left > STUB ? left : Math.max(0, this.reach.run(e, endOf(e, -dir)).run - gone);
  }

  private usable(e: WEdge) {
    const c = e.corridor;
    return walkEdge(e) && !e.deck && !e.passage && !!c && !c.closed && !c.cutOff && !c.shut && !(e.clipped && !c.spine) && !this.reach.scrap(e);
  }

  watch(a: Agent) {
    const sim = this.sim, now = sim.time, g = a.goal, e = a.edge;
    let r = this.runs.get(a);
    if (!r || now - r.seen > 1.5 || now < r.seen) this.runs.set(a, (r = { seen: now, dash: null, tried: null, e: null, dir: 0, hops: 0 }));
    r.seen = now;
    if (r.dash || e?.deck || e?.passage || e?.kind === 'crossing' || a.timer <= 0) return;
    if (g) {
      if (g.way || g === r.tried || this.budget <= 0) return;
      r.tried = g;
      if (e) {
        if (this.room(e, rawOf(e, a.dir, a.s), a.dir) >= ROOM && !this.reach.scrap(e)) return;
      }
      this.budget--;
      this.dash(a, r, g.x - a.position.x, g.z - a.position.z);
      return;
    }
    if (!e?.corridor) return;
    const back = r.e === e && r.dir !== a.dir;
    r.e = e; r.dir = a.dir;
    const n = endOf(e, a.dir), raw = rawOf(e, a.dir, a.s), left = e.len - a.s - short(e, n);
    if (back) { this.cornered(a, r); return; }
    if (left > 6) return;
    if (reaches(e, n)) {
      if (!a.next) return;
      if (a.next !== e && this.reach.run(a.next, n).run >= Math.min(ROOM, a.timer * 4)) return;
      const c = this.choose(a, e, n);
      if (c) { if (c !== a.next) { a.next = c; this.tally.turned++; } return; }
      if (a.next !== e) return;
    }
    if (left < 4.5) this.cornered(a, r);
  }

  private choose(a: Agent, e: WEdge, n: WNode) {
    let best: WEdge | null = null, score = -Infinity;
    const want = Math.min(ROOM, a.timer * 4);
    for (const c of n.edges) {
      if (!this.reach.opens(e, c, n) || this.reach.run(c, n).run < want) continue;
      const m = other(c, n);
      c.line.sample(c.a === n ? Math.min(c.len, 8) : Math.max(0, c.len - 8), q);
      const k = dist(q.x - a.threatX, q.z - a.threatZ) + 0.3 * dist(m.x - a.threatX, m.z - a.threatZ) - (c.kind === 'crossing' ? 3 : 0);
      if (k > score) { score = k; best = c; }
    }
    return best;
  }

  private cornered(a: Agent, r: Run) {
    if (this.budget <= 0) { r.dir = 0; return; }
    this.budget--;
    if (r.hops < 2 && this.dash(a, r, a.position.x - a.threatX, a.position.z - a.threatZ)) { r.hops++; return; }
    this.stop(a, a.edge);
  }

  private dash(a: Agent, r: Run, hx: number, hz: number) {
    const sim = this.sim, p = a.position, { ensure, levels } = sim.host(), F = sim.footing, keep = sim.crowd.keepOut;
    const tx = a.threatX, tz = a.threatZ, d0 = dist(p.x - tx, p.z - tz), hl = dist(hx, hz) || 1;
    const layered = levels.near(p.x, p.z), near = recoveryOf(sim).standing;
    const list: { e: WEdge; s: number; d: number }[] = [];
    for (const e of sim.net.edgesNear(p.x, p.z, 18)) {
      if (!walkEdge(e) || e.deck || e.passage || e.len < 2 || e.corridor?.closed || e.corridor?.cutOff) continue;
      const s = e.line.project(p.x, p.z);
      e.line.sample(s, q);
      const d = dist(q.x - p.x, q.z - p.z);
      if (d <= 18) list.push({ e, s, d });
    }
    list.sort((u, v) => u.d - v.d);
    const outs: Out[] = [];
    for (const { e, s: s0 } of list.slice(0, 8)) {
      ensure(e);
      if (!this.usable(e) || (layered && Math.abs(levels.on(e, s0) - p.y) > 0.9)) continue;
      const c = e.corridor!;
      for (const dir of [1, -1]) for (const lead of [4, 9]) {
        const s = clamp(s0 + dir * lead, c.from, c.to);
        if ((e === a.edge && dir === a.dir) || this.room(e, s, dir) < ROOM * 1.5) continue;
        const l = roomAt(e, s), run = dist(l.x - p.x, l.z - p.z), gain = dist(l.x - tx, l.z - tz) - d0;
        if (run > 22 || gain < (d0 > 15 ? -1 : 0.5)) continue;
        const t = segT(tx, tz, p.x, p.z, l.x, l.z), by = dist(p.x + (l.x - p.x) * t - tx, p.z + (l.z - p.z) * t - tz);
        if (by < Math.min(d0 - 0.5, 5)) continue;
        e.line.sample(clamp(s + dir * 10, 0, e.len), q);
        const on = dist(q.x - tx, q.z - tz) - d0, lean = run > 0.5 ? ((l.x - p.x) * hx + (l.z - p.z) * hz) / (run * hl) : 0;
        outs.push({ e, s, dir, x: l.x, z: l.z, score: gain + on * 0.8 - run * 0.5 + lean * 3 });
      }
    }
    outs.sort((u, v) => v.score - u.score);
    const road = F.lanes.on(p.x, p.z);
    for (const o of outs.slice(0, 6)) {
      if (parkedAt(near, o.x, o.z, p.y, 0.6) || sim.obs.rails.crosses(p.x, p.z, o.x, o.z, p.y)) continue;
      if (keep.any && keep.crosses(p.x, p.z, o.x, o.z)) continue;
      if (!road && F.across(p.x, p.z, o.x, o.z)) continue;
      if (!F.around.clear(p.x, p.z, o.x, o.z, 0.27, { road: 'any', taken: (x, z, k) => !!parkedAt(near, x, z, p.y, k) }, 0.5, 0.4)) continue;
      sim.crowd.host.setEdge(a, o.e, o.dir, rawOf(o.e, o.dir, o.s));
      a.stuck = 0; a.checkT = 0; a.checkX = p.x; a.checkZ = p.z;
      r.e = o.e; r.dir = o.dir;
      const run = dist(o.x - p.x, o.z - p.z);
      if (run > 1.8) {
        const goal: NonNullable<Agent['goal']> = { x: o.x, z: o.z, then: 'route' };
        a.goal = goal; r.tried = goal;
        r.dash = { goal, e: o.e, dir: o.dir, until: sim.time + run / 3 + 1.5 };
        this.dashing.add(a);
      }
      this.tally.steered++;
      return true;
    }
    return false;
  }

  private stop(a: Agent, e: WEdge | null) {
    const sim = this.sim, c = sim.crowd, p = a.position, m = mindOf(a);
    m.panic = 0; m.cool = Math.max(m.cool, sim.time + 12);
    a.state = 'walk'; a.timer = 20 + (a.id % 15); a.next = null; a.goal = null; a.stuck = 0; a.checkT = 0; a.checkX = p.x; a.checkZ = p.z;
    this.tally.stopped++;
    if (!e || e.kind === 'crossing') c.host.rejoin(a);
    if (!a.alive || a.state !== 'walk' || sim.footing.lanes.on(p.x, p.z)) return;
    c.start(a, 'watch', 2 + (a.id % 5) * 0.3, dist(p.x - a.threatX, p.z - a.threatZ) < 12 ? 'calm_down' : 'catch_breath', { x: a.threatX, z: a.threatZ });
  }
}
