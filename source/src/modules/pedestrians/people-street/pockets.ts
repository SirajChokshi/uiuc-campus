import { searching, type Field, type Job } from '../actors/grid.ts';
import type { Agent } from '../agent.ts';
import { wayOut } from '../bugpeds/spurs.ts';
import type { FootingHost, Way } from '../footing/footing.ts';
import { roomAt } from '../footing/mend.ts';
import { sweep } from '../footing/sweep.ts';
import { walkEdge, type WEdge, type WNode } from '../network.ts';
import type { Sim } from '../sim.ts';
import { clamp, dist } from '../util.ts';

const SCRAP = 40;
const REACH = 45;
const BRANCH = 120;
const FEW = 0.05;

export interface PocketHost {
  host: FootingHost;
  opens(e: WEdge, c: WEdge, n: WNode): boolean;
  pending(e: WEdge): boolean;
  usable(e: WEdge): boolean;
  settle(a: Agent): void;
}

interface Exit { pts: number[]; e: WEdge }
interface Pocket { edges: WEdge[]; exit?: Exit | null; at: number; job?: Job<Exit | null> }

const barred = (e: WEdge, n: WNode) => !!e.corridor?.barred && n === (e.corridor.barred === 'a' ? e.a : e.b);
const far = (e: WEdge, n: WNode) => (e.a === n ? e.b : e.a);

export class Pockets {
  private sim: Sim;
  private h: PocketHost;
  private of = new WeakMap<WEdge, Pocket>();
  private queue: WEdge[] = [];
  private waiting: WEdge[] = [];
  private jobs: Pocket[] = [];
  private rest = new WeakMap<Agent, number>();
  private due = 0;
  private out = new Map<WEdge, number>();
  private ends: WEdge[] = [];
  private later: WEdge[] = [];

  constructor(sim: Sim, h: PocketHost) { this.sim = sim; this.h = h; }

  reset() { this.jobs = []; this.of = new WeakMap(); }

  examine(e: WEdge) {
    if (this.ends.length < 50 && !this.ends.includes(e)) this.ends.push(e);
    if (!e.corridor?.closed && (e.len < SCRAP || e.corridor?.cutOff) && !this.queue.includes(e)) this.queue.push(e);
    for (const n of [e.a, e.b]) for (const o of n.edges) if (o !== e && !o.corridor?.closed && (o.len < SCRAP || o.corridor?.cutOff) && !this.queue.includes(o)) this.queue.push(o);
  }

  update(dt: number) {
    if ((this.waiting.length || this.later.length) && (this.due -= dt) <= 0) {
      this.due = 0.5;
      for (const e of this.waiting) this.queue.push(e);
      for (const e of this.later) this.ends.push(e);
      this.waiting = []; this.later = [];
    }
    for (let n = 0; this.queue.length && n < 3; n++) this.judge(this.queue.pop()!);
    if (!this.queue.length && this.ends.length) {
      const e = this.ends.pop()!;
      for (const n of [e.a, e.b]) for (const o of n.edges) if (!o.corridor?.closed && !o.corridor?.cutOff && !this.trace(o, n)) { this.later.push(e); break; }
    }
    const k = this.jobs[0];
    if (k) {
      const end = performance.now() + 0.4;
      do {
        const r = k.job!.next();
        if (r.done) { this.found(k, r.value); this.jobs.shift(); break; }
      } while (this.h.host.slice === undefined || performance.now() < end);
    }
  }

  private found(k: Pocket, r: Exit | null) { k.job = undefined; k.at = this.sim.time; k.exit = r; }

  private judge(first: WEdge) {
    const { host } = this.h;
    host.ensure(first);
    if (first.corridor!.closed) return;
    const seen = new Set<WEdge>([first]), todo: [WEdge, WNode][] = [];
    let len = first.len, unsure = this.h.pending(first);
    const spread = (e: WEdge, n: WNode) => { if (!barred(e, n)) todo.push([e, n]); };
    spread(first, first.a); spread(first, first.b);
    while (todo.length && len < SCRAP) {
      const [e, n] = todo.pop()!;
      for (const o of n.edges) {
        if (o === e || seen.has(o) || o.corridor?.closed) continue;
        host.ensure(o);
        if (this.h.pending(o)) unsure = true;
        if (!this.h.opens(e, o, n)) continue;
        seen.add(o); len += o.len;
        spread(o, far(o, n));
        if (len >= SCRAP) break;
      }
    }
    if (len >= SCRAP) { for (const e of seen) if (e.corridor!.cutOff) { e.corridor!.cutOff = false; this.of.delete(e); this.ends.push(e); } return; }
    if (unsure) { if (!this.waiting.includes(first)) this.waiting.push(first); return; }
    const edges = [...seen], old = this.of.get(first);
    const k = old && old.edges.length === edges.length && edges.every((e) => old.edges.includes(e)) ? old : { edges, at: 0 };
    for (const e of edges) { if (!e.corridor!.cutOff) this.ends.push(e); e.corridor!.cutOff = true; this.of.set(e, k); this.out.delete(e); }
    if (this.queue.length) this.queue = this.queue.filter((e) => !seen.has(e));
  }

  private trace(e: WEdge, n: WNode) {
    const { host } = this.h;
    host.ensure(e);
    if (this.h.pending(e)) return false;
    if (this.onward(e, n).length) { this.forget(e, n); return true; }
    const chain: [WEdge, number][] = [];
    let len = 0;
    for (;;) {
      chain.push([e, e.a === n ? 1 : -1]);
      len += e.len;
      if (len > BRANCH) return true;
      if (this.h.pending(e)) return false;
      const m = far(e, n), next = this.onward(e, m);
      if (next.length > 1) break;
      if (!next.length) return true;
      e = next[0]; n = m;
    }
    for (const [c, dir] of chain) this.out.set(c, dir);
    return true;
  }
  private forget(e: WEdge, n: WNode) {
    while (this.out.delete(e)) {
      const m = far(e, n), next = this.onward(e, m).find((o) => this.out.has(o));
      if (!next) return;
      e = next; n = m;
    }
  }
  private onward(e: WEdge, n: WNode) {
    const list: WEdge[] = [];
    if (barred(e, n)) return list;
    for (const o of n.edges) {
      if (o === e || o.corridor?.closed || o.corridor?.cutOff) continue;
      this.h.host.ensure(o);
      if (this.h.opens(e, o, n)) list.push(o);
    }
    return list;
  }
  weigh(a: Agent, c: WEdge, n: WNode) {
    if (!this.out.size || a.mind?.errand || a.state === 'flee') return 1;
    const dir = this.out.get(c);
    return dir !== undefined && (dir > 0 ? c.b : c.a) === n && !this.out.has(a.edge!) ? FEW : 1;
  }

  watch(a: Agent) {
    const e = a.edge;
    if (!e?.corridor?.cutOff || a.state !== 'walk' || a.goal || a.passage || a.mind?.act || (a.group && a.group.leader !== a) || this.sim.populating) return;
    const now = this.sim.time;
    if ((this.rest.get(a) ?? 0) > now) return;
    const k = this.of.get(e);
    if (!k) { this.rest.set(a, now + 1); this.queue.push(e); return; }
    if (k.exit === undefined || (k.exit && (this.sim.footing.closed(k.exit.e) || now - k.at > 120)) || (!k.exit && now - k.at > 60)) {
      if (!k.job) { k.exit = undefined; k.job = this.search(k, a.position.y); this.jobs.push(k); }
      return;
    }
    if (!k.exit) { this.rest.set(a, now + 10); return; }
    this.rest.set(a, now + 8);
    this.leave(a, k.exit);
  }

  private *search(k: Pocket, y: number): Job<Exit | null> {
    const sim = this.sim, obs = sim.obs, lanes = sim.footing.lanes;
    const root = k.edges.reduce((m, e) => (e.len > m.len ? e : m)), c = root.corridor!;
    const from = roomAt(root, (c.from + c.to) / 2);
    const near = sim.net.edgesNear(from.x, from.z, REACH).filter((e) => walkEdge(e) && !e.deck && !e.through && !sim.footing.closed(e) && !k.edges.includes(e))
      .map((e) => { const s = e.line.project(from.x, from.z), q = e.line.sample(s); return { e, s, d: dist(q.x - from.x, q.z - from.z) }; })
      .filter((n) => n.d < REACH).sort((u, v) => u.d - v.d);
    const field: Field = {
      cost: (x, z) => (lanes.on(x, z) || obs.hits(x, z, 0.34) || obs.inWater(x, z) || obs.buildingAt(x, z) || this.h.host.taken(x, z, y, 0.2) ? 0 : 1),
      step: (x, z, u, v) => !obs.crossesWall(x, z, u, v),
      clear: (x, z, u, v) => !sweep(obs, x, z, u, v, 0.31) && lanes.over(x, z, u, v) === 0,
    };
    const tried: { x: number; z: number }[] = [];
    for (const n of near) {
      if (tried.length >= 3) break;
      this.h.host.ensure(n.e);
      if (this.h.pending(n.e) || !this.h.usable(n.e)) continue;
      const m = n.e.corridor!, to = roomAt(n.e, clamp(n.s, m.from, m.to));
      if (lanes.on(to.x, to.z) || tried.some((t) => dist(t.x - to.x, t.z - to.z) < 12)) continue;
      tried.push(to);
      const pts = yield* searching(field, from.x, from.z, to.x, to.z, { cell: 0.7, margin: 22, limit: 2500, weight: 1.6 });
      if (pts) return { pts, e: n.e };
    }
    return null;
  }

  private leave(a: Agent, x: Exit) {
    const p = a.position, obs = this.sim.obs, pts = x.pts;
    let i = -1;
    for (let j = pts.length - 2; j >= 0; j -= 2) if (dist(pts[j] - p.x, pts[j + 1] - p.z) < 30 && !sweep(obs, p.x, p.z, pts[j], pts[j + 1], 0.25) && this.sim.footing.lanes.over(p.x, p.z, pts[j], pts[j + 1]) === 0) { i = j; break; }
    let route: number[];
    if (i >= 0) route = pts.slice(i);
    else {
      const leg = this.sim.footing.around.find(p.x, p.z, pts[0], pts[1], { road: 'keep' }, 500);
      if (!leg) return;
      route = [...leg.slice(0, -2), ...pts];
    }
    const gx = route[route.length - 2], gz = route[route.length - 1], e = x.e, s = e.line.project(gx, gz), dir = this.out.get(e) ?? wayOut(this.sim.net, e, a.id % 2 ? 1 : -1);
    this.h.settle(a);
    this.h.host.setEdge(a, e, dir, dir > 0 ? s : e.len - s);
    const way: Way = { pts: route, i: 0, tries: 1 };
    a.goal = { x: gx, z: gz, then: 'route', way };
    a.state = 'walk';
  }
}
