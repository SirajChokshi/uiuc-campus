import type { XZ } from '../../../core/data.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Lane } from '../graph.ts';
import type { Agent, Signal, Sim } from '../sim.ts';
import type { Chauffeur, ChauffeurAsk, ChauffeurDrive, KerbStop } from './api.ts';
import type { Helms } from './hook.ts';
import { CAR_SIZE, Kerbs, type Berth, type Ground, type Size } from './kerb.ts';
import { HANDLING, load } from './pace.ts';
import { Pilot, seat, type Owner } from './pilot.ts';
import { committed, Planner, type Trip } from './plan.ts';

export interface Garage {
  agent(v: Vehicle): Agent | null;
  usable(v: Vehicle): boolean;
  take(v: Vehicle, make: () => Agent): Agent;
  hold?(b: Berth, secs?: number): () => void;
}

const sizeOf = (v?: Vehicle): Size => (v && v.size?.x > 0.2 && v.size.z > 0.5 ? { hw: Math.min(v.size.x / 2, 1.8), hl: Math.min(v.size.z / 2, 10) } : CAR_SIZE);
const ok = (p: XZ | undefined): p is XZ => !!p && Number.isFinite(p[0]) && Number.isFinite(p[1]);

export class Chauffeurs implements Chauffeur, Owner, Helms {
  readonly sim: Sim;
  private garage: Garage;
  private ground: () => Ground;
  private made: Planner | null = null;
  private pilots = new Map<Vehicle, Pilot>();
  private waves = new Map<Agent, number>();

  constructor(sim: Sim, garage: Garage, ground: () => Ground) { this.sim = sim; this.garage = garage; this.ground = ground; }

  get planner() { return (this.made ??= new Planner(this.sim.g, new Kerbs(this.sim.g, this.ground()))); }

  wave(a: Agent, secs: number) { this.waves.set(a, this.sim.time + secs); }
  waved(a: Agent) {
    if (a.helm) return true;
    const t = this.waves.get(a);
    if (t === undefined) return false;
    if (t < this.sim.time || a.dead) { this.waves.delete(a); return false; }
    return true;
  }
  light(_a: Agent, sig: Signal): Signal { return sig === 'green' ? 'green' : 'none'; }
  rank(a: Agent) { return a.helm ? 500 : 400; }
  hurry(a: Agent, v: number) { return this.waves.size && this.waved(a) ? Math.min(a.h.top, v * 1.3) : v; }
  hold(b: Berth) { return this.garage.hold?.(b) ?? (() => {}); }
  drop(p: Pilot) {
    for (const [v, q] of this.pilots) if (q === p) this.pilots.delete(v);
    if (!this.pilots.size) { this.sim.helms = null; this.waves.clear(); }
  }

  private from(v: Vehicle | undefined) {
    const a = v ? this.garage.agent(v) : null;
    return a && !a.dead && !a.parked && a.v > 3 && !(a.helm && (a.helm as Pilot).phase !== 'drive') ? committed(a) : undefined;
  }

  private trip(v: Vehicle | undefined, ask: ChauffeurAsk) {
    const a = v ? this.garage.agent(v) : null, size = a ? { hw: a.hw, hl: a.hl } : sizeOf(v);
    this.planner.load = load(this.sim.limits.cars * this.sim.density);
    const t = this.planner.plan(ask, size, this.sim.time, this.from(v));
    if (!t || !this.sim.bodies.length || ask.arrive !== undefined) return t;
    let alt = this.shunned.get(t);
    if (!alt) this.shunned.set(t, (alt = this.planner.shun(t, ask, size, this.sim.bodies, this.from(v), true)));
    return alt;
  }
  private shunned = new WeakMap<Trip, Trip>();

  plan(ask: ChauffeurAsk) {
    if (!ask || !ok(ask.from) || !ok(ask.to)) return null;
    return this.trip(ask.v, ask)?.plan ?? null;
  }

  drive(v: Vehicle, ask: Omit<ChauffeurAsk, 'from' | 'yaw' | 'v'>): ChauffeurDrive | null {
    if (!v || !ask || !ok(ask.to) || !this.garage.usable(v)) return null;
    const old = this.pilots.get(v);
    if (old?.phase === 'turn') old.end();
    const full: ChauffeurAsk = { ...ask, from: [v.position.x, v.position.z], yaw: v.yaw, v };
    let t = this.trip(v, full);
    const jam = old?.jam();
    if (t && jam && old) {
      const alt = this.planner.plan(full, old.size, this.sim.time, committed(old.a), jam, true);
      if (alt && alt.plan.metres < (old.brief ? t.plan.metres * 1.2 + 60 : t.plan.metres * 1.6 + 300)) t = alt;
    }
    return t && this.start(v, t, full);
  }

  pullOver(v: Vehicle): ChauffeurDrive | null {
    if (!v || !this.garage.usable(v)) return null;
    let a = this.garage.agent(v);
    const old = this.pilots.get(v);
    if (old?.phase === 'wait') return old.view;
    if (old?.phase === 'turn') old.end();
    if (!a) {
      const o = this.planner.origins(v.position.x, v.position.z, v.yaw)[0];
      if (!o) return null;
      a = this.adopt(v, o.lane);
    }
    const least = (a.v * a.v) / 7 + 8, size = { hw: a.hw, hl: a.hl };
    const t = this.planner.ahead(a, least, size, v, least + 250);
    return t && this.start(v, t, { from: [a.x, a.z], yaw: a.yaw, v, to: [t.berth.stop.x, t.berth.stop.z] });
  }

  private start(v: Vehicle, t: Trip, ask: ChauffeurAsk): ChauffeurDrive {
    this.pilots.get(v)?.end();
    let a = this.garage.agent(v);
    if (a && t.k < 0 && (a.lane.src || a.lane.edge !== (t.plan.turns ? t.start.edge.rev : t.start.edge))) a = this.reseat(a, t);
    if (!a) {
      const lane = t.plan.turns ? this.facing(v, t) : t.start;
      a = this.adopt(v, lane);
    }
    if (a.mood) this.sim.life.undress(a);
    a.h = { ...HANDLING, top: a.h.top };
    a.siren = false; a.passing = null; a.intend = null; a.push = 0; a.pull = 0; a.stuck = a.still = 0;
    this.sim.helms = this;
    const p = new Pilot(this, a, t.k < 0 && !t.plan.turns ? { ...t, start: a.lane, s: a.s } : t, ask, v);
    this.pilots.set(v, p);
    try { p.begin(); } catch (e) { p.end(); this.sim.helmOps.park(a); throw e; }
    return p.view;
  }

  private adopt(v: Vehicle, lane: Lane) {
    return this.garage.take(v, () => {
      const { x, z } = v.position, a = this.sim.adopt(v.kind, x, z, v.yaw, v.speed, lane, lane.path.project(x, z).s);
      seat(this.sim, a, x, z, v.yaw);
      return a;
    });
  }

  private facing(v: Vehicle, t: Trip) {
    const e = t.start.edge.rev ?? t.start.edge;
    return this.planner.origins(v.position.x, v.position.z, v.yaw).find((o) => o.lane.edge === e)?.lane ?? e.lanes[e.lanes.length - 1];
  }

  private reseat(a: Agent, t: Trip) {
    const ops = this.sim.life.ops, lane = t.plan.turns ? (t.start.edge.rev ?? t.start.edge).lanes[0] : t.start;
    this.sim.helmOps.free(a);
    ops.enlist(a, false);
    a.lane = lane; a.s = lane.path.project(a.x, a.z).s; a.prev = a.prev2 = null; a.plan = []; a.rounding = null;
    ops.glide(a, 0, 1); a.shift = a.shiftGoal = 0;
    ops.enlist(a, true);
    return a;
  }

  has(v: Vehicle) {
    const p = this.pilots.get(v);
    if (!p) return false;
    if (p.a.dead || p.a.helm !== p || this.garage.agent(v) !== p.a) { p.end(); return false; }
    return true;
  }

  starts(to: XZ, o: { arrive?: number; near?: XZ; least?: number; most?: number } = {}) {
    this.planner.load = load(this.sim.limits.cars * this.sim.density);
    return ok(to) ? this.planner.starts(to, o, (x, z) => this.sim.host.visible(x, z)) : [];
  }

  stopAt(to: XZ, near?: XZ, v?: Vehicle): KerbStop | null {
    if (!ok(to)) return null;
    const b = this.planner.stopAt(to, near, sizeOf(v), v);
    if (!b) return null;
    if (this.garage.hold) {
      this.kept?.();
      this.kept = this.garage.hold(b, 20);
    }
    return b.stop;
  }
  private kept: (() => void) | null = null;
}
