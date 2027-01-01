import { outlook } from '../../../../core/outlook.ts';
import type { Agent } from '../../agent.ts';
import type { WEdge } from '../../network.ts';
import type { Field } from '../../reactions/route.ts';
import type { Door } from '../../spots.ts';
import { dist, type Sample } from '../../util.ts';
import type { Layer, MakeLayer, Street } from '../api.ts';
import { Errands } from './errands.ts';
import { Flight } from './flight.ts';
import { free, Leaving } from './leave.ts';
import { endOf, other, Reach } from './reach.ts';

const EVERY = 0.4, RANGE = 70;
const SURVEY = 4;
const SHUN = 30;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

interface Trail { e: WEdge; dir: number; x: number; z: number; at: number; turns: number }

export class Unstick implements Layer {
  readonly name = 'unstick';
  readonly reach: Reach;
  readonly errands: Errands;
  readonly leaving: Leaving;
  readonly flight: Flight;
  shunned = 0;
  private s: Street;
  private clock = 0;
  private survey = 0;
  private next = 0;
  private surveying: Generator<void> | null = null;
  private trails = new WeakMap<Agent, Trail>();
  private judged = new WeakMap<Agent, WEdge>();
  private sliced: boolean;

  constructor(s: Street) {
    this.s = s;
    this.reach = new Reach(s.sim);
    this.errands = new Errands(s.sim, this.reach);
    this.leaving = new Leaving(s.sim, this.reach);
    this.flight = new Flight(s.sim, this.reach);
    this.sliced = !!s.sim.host().world.harvest;
  }

  reset() { this.reach.reset(); this.leaving.reset(); this.flight.reset(); this.clock = this.survey = 0; this.surveying = null; }

  update(dt: number) {
    const sim = this.s.sim, list = sim.agents, near = list.length, n = near + sim.far.n;
    if (!n || sim.populating || (outlook.thin && !sim.wanted)) return;
    this.leaving.update(this.sliced);
    this.flight.update();
    if (!this.surveying && (this.survey -= dt) <= 0) { this.survey = SURVEY; this.surveying = this.errands.survey(sim.focus.x, sim.focus.z); }
    while (this.surveying) {
      if (this.surveying.next().done) this.surveying = null;
      else if (this.sliced) break;
    }
    let may = true;
    const ways = (sim.classChange.surge as unknown as { ways?: { door: Door; field: Field }[] }).ways;
    if (ways?.length) {
      if (this.next >= ways.length) this.next = 0;
      for (let i = 0; i < 4 && may; i++) { const w = ways[this.next++ % ways.length]; may = !this.errands.mend(w.field, w.door); }
    }
    const i0 = Math.floor(this.clock * n);
    this.clock = Math.min(1, this.clock + dt / EVERY);
    const i1 = Math.floor(this.clock * n);
    if (this.clock >= 1) this.clock = 0;
    for (let i = i1 - 1; i >= i0; i--) {
      const a = i < near ? list[i] : sim.far.nth(i - near, RANGE);
      if (!a || !a.alive || a.dist > RANGE || a.npc) continue;
      if (a.state === 'flee') { this.flight.watch(a); continue; }
      const err = a.mind?.errand;
      if (err && may) may = !this.errands.mend(err.field, err.door);
      if (a.edge && free(a)) this.look(a, a.edge);
    }
  }

  private look(a: Agent, e: WEdge) {
    const sim = this.s.sim, now = sim.time, p = a.position;
    if (e.deck || e.passage || !e.corridor) return;
    const scrap = this.reach.scrap(e);
    if (scrap) { this.leaving.help(a, scrap); return; }

    let t = this.trails.get(a);
    if (!t) this.trails.set(a, (t = { e, dir: a.dir, x: p.x, z: p.z, at: now, turns: 0 }));
    if (t.e === e && t.dir !== a.dir) {
      if (now - t.at > 40 || dist(p.x - t.x, p.z - t.z) > 25) t.turns = 0;
      if (!t.turns) { t.x = p.x; t.z = p.z; t.at = now; }
      if (++t.turns >= 2) {
        t.turns = 0;
        if (a.mind?.errand) sim.crowd.living.done(a);
        this.leaving.help(a, new Set([e]));
      }
    }
    t.e = e; t.dir = a.dir;

    const err = a.mind?.errand;
    if (err) this.errands.guide(a, err);
    if (a.mind?.errand) return;
    if (this.errands.astray(a) && this.turnOut(a, e)) return;
    const c = a.next;
    if (!c || c === e || this.judged.get(a) === c) return;
    this.judged.set(a, c);
    const n = endOf(e, a.dir);
    if (n.edges.length < 3 || sim.crowd.keepOut.any) return;
    const r = this.reach.run(c, n);
    if (r.run > (r.cut ? SHUN : SHUN / 2)) return;
    e.line.sample(e.b === n ? Math.max(0, e.len - 5) : Math.min(e.len, 5), q);
    const hx = n.x - q.x, hz = n.z - q.z, hl = dist(hx, hz) || 1;
    let best: WEdge | null = null, score = -Infinity;
    for (const o of this.reach.ways(e, n)) {
      if (o === c || o.corridor?.shut || this.reach.run(o, n).run <= SHUN) continue;
      const m = other(o, n), k = ((m.x - n.x) * hx + (m.z - n.z) * hz) / ((dist(m.x - n.x, m.z - n.z) || 1) * hl) - (o.kind === 'crossing' ? 1 : o.kind === 'cycle' ? 0.5 : 0);
      if (k > score) { score = k; best = o; }
    }
    if (best) { sim.far.reroute(a, best); this.judged.set(a, best); this.shunned++; }
  }

  private turnOut(a: Agent, e: WEdge) {
    const left = this.reach.run(e, endOf(e, -a.dir)).run - a.s;
    if (!(left < SHUN) || left < 6 || this.reach.run(e, endOf(e, a.dir)).run < Infinity) return false;
    this.s.crowd.host.setEdge(a, e, -a.dir, e.len - a.s);
    this.shunned++;
    return true;
  }
}

export const make: MakeLayer = (s) => new Unstick(s);
