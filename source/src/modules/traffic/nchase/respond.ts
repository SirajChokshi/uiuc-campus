import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle, VehicleKind } from '../../vehicles/api.ts';
import { driverOf, knownDriver, noteWalker, seatDriver, onFoot } from '../../vehicles/occupant.ts';
import { Wardrobe, second, type Outfit } from '../drive-firecrew/duty.ts';
import { CAR, type Hit, type Lane } from '../graph.ts';
import { startHeight } from '../ground.ts';
import { sample } from '../path.ts';
import type { Agent, Sim } from '../sim.ts';
import { approach } from './approach.ts';
import { crewLook } from './crew-look.ts';
import { pullOut } from './depart.ts';
import { engineEnd, onBody } from '../../fx/fire/vehicles/end.ts';
import { douse, doused, hush, neglect, rekindle, tend } from './scene.ts';
import { ridersKept, ridersOpen } from '../peaceful-borrow/borrow.ts';

export interface Depot {
  surface(x: number, z: number, nearY?: number): number;
  visible(x: number, z: number): boolean;
  take(v: Vehicle, lane: Lane, s: number, speed: number): Agent;
  park(v: Vehicle): void;
  agent(v: Vehicle): Agent | undefined;
  dismiss(v: Vehicle, a: Agent): void;
  hose?(to: V3): Jet;
  outfit?: Outfit;
}
export interface Jet { on: boolean; update(dt: number, from: V3, to: V3): boolean; dispose(): void }

export const OWNER = 'responders';
const CALL = 2.5, REST = 45;
const BADLY = 30;
const NEAR = 130;
const HALF: Partial<Record<VehicleKind, number>> = { firetruck: 4.8, ambulance: 3.3 };

const LINES = {
  fire: ['Everybody back from the car!', 'Keep clear, we’ve got this!', 'Stay back, let us work!'],
  out: ['Fire’s out.', 'That’s knocked down.', 'All clear, it’s out.'],
  medic: ['Is anybody hurt?', 'Paramedics! Who was driving?', 'Did anyone get hurt here?'],
  back: ['Please stay back, folks.', 'Give us some room, please.'],
  done: ['Nobody hurt. We’re heading out.', 'All clear here. Let’s pack up.'],
};

type Phase = 'coming' | 'working' | 'boarding';
interface Beat { dur: number; until?: () => boolean }
interface Hand { a: Actor; seat: 'driver' | 'passenger'; run: Generator<Beat>; beat: Beat | null; t: number }
interface Call {
  kind: 'firetruck' | 'ambulance';
  wrecks: Vehicle[];
  x: number; y: number; z: number;
  v: Vehicle; a: Agent;
  phase: Phase; t: number; age: number;
  crew: Hand[];
  jet: Jet | null; nozzle: Actor | null; target: Vehicle | null;
  over: boolean;
  post: V3 | null;
  goal: Hit;
}

const P = sample();
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);
function at(v: Vehicle, lx: number, lz: number, up = 0): V3 {
  const c = Math.cos(v.yaw), s = Math.sin(v.yaw);
  return { x: v.position.x + lx * c + lz * s, y: v.position.y + up, z: v.position.z - lx * s + lz * c };
}
export const engineOf = (v: Vehicle) => onBody(v, 0, Math.min(1.3, v.size.y * 0.65), engineEnd(v) * (v.size.z / 2 - 0.9));

export class Responders {
  call: Call | null = null;
  private ctx: Ctx; private sim: Sim; private depot: Depot; private rng: () => number;
  private pending: { v: Vehicle; due: number }[] = [];
  private rest = 0; private tick = 0;
  private said = new Set<string>();
  private strays: Vehicle[] = [];
  private looks: Wardrobe | null = null;
  private leaving: { a: Agent; wrecks: Vehicle[]; until: number } | null = null;

  constructor(ctx: Ctx, sim: Sim, depot: Depot) {
    this.ctx = ctx; this.sim = sim; this.depot = depot; this.rng = ctx.rng('responders');
    const cast = () => (this.looks ??= new Wardrobe(() => ctx.services.characters?.models?.() ?? [], (id) => depot.outfit?.tags?.(id), (a) => ctx.services.characters?.resolve?.(a) ?? a));
    ctx.events.on('vehicle:wrecked', ({ vehicle }) => { cast(); if (vehicle) rekindle(vehicle); this.report(vehicle); });
    ctx.events.on('traffic:handover', ({ vehicle, reason }) => { if (reason === 'hit') { cast(); this.report(vehicle); } });
    ctx.events.on('vehicle:repaired', ({ vehicle, health }) => { if (vehicle?.owner === 'own' && health >= 99.5) this.callOff(vehicle); });
  }

  private get S() { return this.ctx.services; }
  private alive(v: Vehicle) { return this.S.vehicles.all.includes(v); }

  private report(v: Vehicle) {
    if (!v || v.size.x < 1.2 || v.owner === 'activities' || v.owner === 'police' || v.owner === 'scenario' || v.owner === OWNER || doused(v)) return;
    if (this.pending.some((p) => p.v === v)) return;
    this.pending.push({ v, due: this.ctx.time + CALL });
  }

  holds(v: Vehicle) { return !!this.call && this.call.wrecks.includes(v); }

  private callOff(v: Vehicle) {
    this.pending = this.pending.filter((p) => p.v !== v);
    const c = this.call;
    if (!c || !c.wrecks.includes(v)) return;
    if (c.wrecks.length > 1) {
      c.wrecks = c.wrecks.filter((w) => w !== v);
      if (c.target === v && c.jet) c.jet.on = false;
      return;
    }
    if (c.phase === 'coming') this.leave(c);
    else if (c.phase === 'working') this.recall(c);
  }

  update(dt: number) {
    if (this.depot.outfit?.busy) this.depot.outfit.update(dt);
    if (!this.call && !this.pending.length && !this.strays.length && !this.leaving) return;
    if (this.call) this.attend(this.call, dt);
    if ((this.tick -= dt) > 0) return;
    this.tick = 0.5;
    if (this.pending.length) this.answer();
    const L = this.leaving;
    if (L && (L.a.dead || this.ctx.time > L.until || L.a.v > 5 || pullOut(this.sim, L.a, L.wrecks))) this.leaving = null;
    if (this.strays.length) this.strays = this.strays.filter((v) => {
      if (!this.alive(v) || v.driver === 'player' || ridersKept(v)) return false;
      ridersOpen(v);
      if (far(v.position, this.S.player.position) < 50 || this.depot.visible(v.position.x, v.position.z)) return true;
      this.S.vehicles.remove(v);
      return false;
    });
  }

  private answer() {
    const now = this.ctx.time;
    for (let i = this.pending.length - 1; i >= 0; i--) {
      const { v, due } = this.pending[i];
      if (now < due) continue;
      const fire = v.health <= 0;
      if ((Math.abs(v.speed) > 1.5 || (!fire && now < due + 3)) && now < due + 10) continue;
      if (fire && v.driver === 'player' && now < due + 30) continue;
      this.pending.splice(i, 1);
      if (!this.alive(v) || v.driver !== 'none' || (!fire && (v.health >= BADLY || v.owner !== 'traffic'))) continue;
      if (this.S.vehicles.status?.(v).condition === 'flooded') continue;
      const c = this.call;
      if (c) {
        if (!c.over && far(v.position, c) < 25 && !c.wrecks.includes(v)) { c.wrecks.push(v); if (fire && c.kind === 'firetruck') tend(v); }
        continue;
      }
      if (now < this.rest - (fire ? REST - 15 : 0)) continue;
      if (far(v.position, this.S.player.position) > NEAR || this.sim.density <= 0 || this.S.activities?.active || this.S.interiors?.inside) continue;
      this.send(v, fire ? 'firetruck' : 'ambulance');
    }
  }

  private send(w: Vehicle, kind: Call['kind']) {
    const { x, y, z } = w.position, V = this.S.vehicles, hl = HALF[kind]!;
    const me = this.S.player.position;
    const plan = approach(this.sim.g, x, z, {
      hl, hw: 1.25, gap: kind === 'firetruck' ? 5 : 4, run: 130, most: 400,
      wreck: { dx: -Math.sin(w.yaw), dz: -Math.cos(w.yaw), hl: w.size.z / 2, hw: w.size.x / 2 },
      hidden: (px, pz) => Math.hypot(px - me.x, pz - me.z) > 70 && !this.depot.visible(px, pz),
      free: (px, pz, dx, dz, moving) => !V.near(px, pz, hl + 8).some((o) => {
        if (!moving && o.driver === 'ai' && o !== w) return false;
        const ox = o.position.x - px, oz = o.position.z - pz;
        return Math.abs(ox * dx + oz * dz) < hl + o.size.z / 2 + 1.5 && Math.abs(oz * dx - ox * dz) < 1.3 + o.size.x / 2 + 0.2;
      }),
      level: (h) => this.level(h, y),
    });
    if (!plan) return;
    const gy = startHeight(this.depot.surface, plan.route.start.lane, plan.route.start.s, plan.x, plan.z);
    if (V.canSpawn && !V.canSpawn(kind, plan.x, plan.z, plan.yaw, gy)) return;
    const modelId = kind === 'firetruck' ? V.models?.(kind).find((m) => m.tags.includes('pumper'))?.id : undefined;
    const v = V.spawn(kind, plan.x, plan.z, plan.yaw, { modelId, owner: OWNER, kinematic: true, driver: 'none', y: gy, enterable: false });
    const a = this.depot.take(v, plan.route.start.lane, plan.route.start.s, 14);
    ridersOpen(v);
    const c: Call = { kind, wrecks: [w], x, y, z, v, a, phase: 'coming', t: 0, age: 0, crew: [], jet: null, nozzle: null, target: null, over: false, post: null, goal: plan.route.goal };
    plan.route.goal.lane.path.at(plan.route.goal.s, P);
    v.siren = true; a.siren = true;
    this.sim.setTrip(a, plan.route, P.x, P.z, () => {}, { urgent: true, speed: kind === 'firetruck' ? 20 : 22 });
    if (kind === 'firetruck') tend(w);
    this.call = c;
    const C = this.S.characters, seeds = [0, 1].map(() => Math.floor(this.rng() * 1e6));
    this.looks?.prepare(c, seeds, knownDriver(C, v));
    if (this.looks) seatDriver(C, v, this.looks.pick(c, seeds[0], 0).look);
  }

  private level(h: Hit, y: number) {
    h.lane.path.at(h.s, P);
    const e = h.lane.edge.road;
    if (!e.bridge && !e.tunnel) return Math.abs(this.depot.surface(P.x, P.z, y) - y) < 3;
    return Math.abs(startHeight(this.depot.surface, h.lane, h.s, P.x, P.z) - y) < 3;
  }

  private go(c: Call, phase: Phase) { c.phase = phase; c.t = 0; }

  private attend(c: Call, dt: number) {
    c.t += dt; c.age += dt;
    const v = c.v, me = this.S.player.position;
    if (!this.alive(v) || v.driver === 'player' || ridersKept(v) || v.health <= 0) return this.end(c, false);
    if (far(me, c) > 320 && far(me, v.position) > 200) return this.end(c, true);
    switch (c.phase) {
      case 'coming': {
        if (c.a.dead) return this.end(c, false);
        const d = far(v.position, c), t = c.a.trip;
        if (t) {
          t.planned = this.sim.time;
          const l = c.a.lane, to = c.goal.lane;
          if (l !== to && l.edge === to.edge && !l.src && !c.a.held.length && c.a.glide === 0 && !c.a.passing && (this.sim.time - c.a.changedAt) > 2)
            this.sim.life.ops.moveTo(c.a, l.edge.lanes[l.index + Math.sign(to.index - l.index)]);
        }
        const stuck = !c.a.lane.src && ((d < 28 && c.a.still > 2) || (d < 45 && c.a.still > 6) || (d < 65 && c.a.still > 12));
        if (c.a.parked || stuck) {
          if (d > 70) return this.leave(c);
          this.arrive(c);
        } else if (c.t > 75) {
          if (!this.depot.visible(v.position.x, v.position.z)) return this.end(c, true);
          this.leave(c);
        }
        return;
      }
      case 'working':
      case 'boarding':
        this.work(c, dt);
        ridersOpen(v);
        return;
      default: { const never: never = c.phase; return never; }
    }
  }

  private arrive(c: Call) {
    const v = c.v;
    const riding = driverOf(this.S.characters, v);
    this.depot.park(v);
    hush(v, true);
    this.go(c, 'working');
    this.S.audio?.play('bus_brake', { at: v.position, volume: 0.6 });
    const seats: Hand['seat'][] = ['driver', 'passenger'];
    seats.forEach((seat, i) => {
      const seed = Math.floor(this.rng() * 1e6);
      const kit = this.depot.outfit, { look, own } = this.looks!.pick(c, seed, i, i ? undefined : riding), who = crewLook(this.S.characters, v, i, look);
      const a = this.S.pedestrians?.spawnActor?.({ x: v.position.x, y: v.position.y, z: v.position.z }, v.yaw, {
        ...onFoot(who), anim: 'idle', greet: false, indoor: false, name: c.kind === 'firetruck' ? 'Firefighter' : 'Paramedic',
      });
      if (!a?.enter) { a?.remove(); return; }
      noteWalker(this.S.characters, a, who);
      void a.enter(v, { seat, instant: true, role: 'companion' });
      const h: Hand = { a, seat, run: i ? this.second(c, a) : this.first(c, a), beat: null, t: 0 };
      c.crew.push(h);
      kit?.join(c, a, i, own && !!who.model);
    });
  }

  private work(c: Call, dt: number) {
    if (c.jet && c.nozzle && c.target) {
      const p = c.nozzle.position, to = engineOf(c.target), d = far(p, to) || 1;
      const from = { x: p.x + ((to.x - p.x) / d) * 0.45, y: p.y + 1.05, z: p.z + ((to.z - p.z) / d) * 0.45 };
      if (!c.jet.update(dt, from, to)) { c.jet.dispose(); c.jet = null; }
    }
    if (c.phase === 'working') {
      let busy = false;
      for (const h of c.crew) {
        if (h.a.state === 'removed') { if (h.seat === 'driver') c.over = true; continue; }
        busy = true;
        if (h.a.state === 'hurt' || h.a.state === 'down') { if (h.a === c.nozzle && c.jet) c.jet.on = false; continue; }
        h.t += dt;
        if (!h.beat || h.t >= h.beat.dur || (h.t > 0.1 && h.beat.until?.())) {
          const n = h.run.next();
          h.beat = n.done ? null : n.value; h.t = 0;
          if (!h.beat) c.over = true;
        }
      }
      if (!busy && c.t > 12) c.over = true;
      if (c.over || c.t > 70) this.recall(c);
      return;
    }
    const aboard = c.crew.every((h) => h.a.state === 'ride' || h.a.state === 'removed');
    if (aboard || c.t > 24) {
      for (const h of c.crew) {
        if (h.a.state === 'removed') continue;
        if (h.a.state === 'ride' || !this.depot.visible(h.a.position.x, h.a.position.z)) h.a.remove();
        else void h.a.dismiss?.();
      }
      c.crew = [];
      this.leave(c);
    }
  }

  private recall(c: Call) {
    c.over = true;
    if (c.jet) c.jet.on = false;
    this.go(c, 'boarding');
    this.depot.outfit?.stow();
    for (const h of c.crew) {
      h.a.play('idle');
      if (h.a.state !== 'ride') void h.a.enter?.(c.v, { seat: h.seat, role: 'companion', speed: 2.6 });
    }
  }

  private leave(c: Call) {
    const v = c.v;
    if (ridersKept(v)) return this.end(c, false);
    this.tidy(c);
    v.siren = false; hush(v, false); v.unoccupied = false;
    let a = this.depot.agent(v);
    if (!a) {
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      const h = this.sim.g.near(v.position.x, v.position.z, 8, CAR).find((q) => { q.lane.path.at(q.s, P); return P.dx * fx + P.dz * fz > 0.5; });
      if (!h) return this.end(c, !this.depot.visible(v.position.x, v.position.z));
      a = this.depot.take(v, h.lane, h.s, 0);
    }
    a.trip = null; a.parked = false; a.ambient = true; a.siren = false; a.shiftGoal = 0; a.passing = null; a.halt = 0; a.still = a.stuck = 0;
    if (!a.lane.src) a.plan = [];
    this.sim.life.dress(a, 'calm');
    this.sim.life.ops.extend(a);
    a.honkAt = this.sim.time + 20;
    this.leaving = { a, wrecks: c.wrecks, until: this.ctx.time + 40 };
    this.depot.dismiss(v, a);
    this.end(c, false);
  }

  private tidy(c: Call) {
    c.jet?.dispose(); c.jet = null;
    for (const w of c.wrecks) neglect(w);
  }

  private end(c: Call, remove: boolean) {
    this.tidy(c);
    for (const h of c.crew) { if (remove || h.a.vehicle) h.a.remove(); else if (h.a.dismiss) void h.a.dismiss(); else h.a.remove(); }
    this.depot.outfit?.end();
    hush(c.v, false);
    if (remove && !ridersKept(c.v)) { this.depot.park(c.v); this.S.vehicles.remove(c.v); }
    else if (this.alive(c.v) && !this.depot.agent(c.v)) {
      c.v.siren = false;
      this.strays.push(c.v);
    }
    this.call = null; this.rest = this.ctx.time + REST;
  }


  private line(list: string[]) {
    let fresh = list.filter((l) => !this.said.has(l));
    if (!fresh.length) { for (const l of list) this.said.delete(l); fresh = list; }
    const l = fresh[Math.floor(this.rng() * fresh.length)];
    this.said.add(l);
    return l;
  }
  private wait(p: Promise<boolean> | undefined, dur: number): Beat {
    let done = !p;
    void p?.then(() => { done = true; });
    return { dur, until: () => done };
  }
  private walk(a: Actor, to: V3, speed: number, dur = 14, within = 0.6) { a.play('idle'); return this.wait(a.walkTo(to, { speed, within, direct: true }), dur); }
  private hold(a: Actor, anim: Anim, dur: number, look?: V3): Beat { a.stop(); if (look) a.face(look); a.play(anim); return { dur }; }

  private beside(w: Vehicle, from: V3, gap: number, along: number, skip?: V3): V3 {
    const hw = w.size.x / 2 + gap, hl = w.size.z / 2 + gap, end = -engineEnd(w);
    const spots: [number, number, number][] = [[hw, along * end, 0], [-hw, along * end, 0], [hw, 0.6 * end, 2], [-hw, 0.6 * end, 2], [hw * 0.8, -hl * end, 4], [-hw * 0.8, -hl * end, 4], [0, -hl * end, 5], [0, hl * end, 8]];
    let best = at(w, hw, 0), low = Infinity;
    for (const [x, z, k] of spots) {
      const p = onBody(w, x, 0, z), cost = far(p, from) + k + (skip && far(p, skip) < 1.4 ? 100 : 0) + (this.open(p) ? 0 : 50);
      if (cost < low) { low = cost; best = p; }
    }
    return best;
  }
  private open(p: V3) {
    if (this.ctx.geo.buildingAt?.(p.x, p.z)) return false;
    return !this.S.vehicles.near(p.x, p.z, 7).some((o) => {
      if (Math.abs(o.speed) > 2) return false;
      const c = Math.cos(o.yaw), s = Math.sin(o.yaw), dx = p.x - o.position.x, dz = p.z - o.position.z;
      return Math.abs(dx * c - dz * s) < o.size.x / 2 + 0.4 && Math.abs(dx * s + dz * c) < o.size.z / 2 + 0.4;
    });
  }
  private out(a: Actor, c: Call) { return this.wait(a.exit?.({ toward: c }), 5); }

  private *first(c: Call, a: Actor): Generator<Beat> {
    yield { dur: 0.6 };
    yield this.out(a, c);
    a.say(this.line(c.kind === 'firetruck' ? LINES.fire : LINES.medic));
    if (c.kind === 'firetruck') {
      const kit = this.depot.outfit;
      for (let n = 0; n < 3; n++) {
        const w = c.wrecks.find((q) => this.alive(q) && q.health <= 0 && !doused(q));
        if (!w) break;
        c.post = this.beside(w, a.position, 2.8, -w.size.z * 0.3);
        if (!n) kit?.carry(a, true, c.post);
        yield this.walk(a, c.post, 3.6, 20);
        const fire = engineOf(w);
        if (kit) { const b = this.hold(a, 'idle', 0.7, fire); kit.aim(a, fire); yield b; } else yield this.hold(a, 'interact', 0.7, fire);
        if (far(a.position, fire) < 12) {
          c.nozzle = a; c.target = w; c.jet = this.depot.hose?.(fire) ?? null;
          kit?.aim(a, fire, c.jet);
          yield { dur: 1.5 };
          douse(w);
          yield { dur: 6 };
          if (c.jet) c.jet.on = false;
          this.S.fx?.decal('wet', { x: fire.x, y: w.position.y, z: fire.z }, { size: 4 });
          kit?.aim(a, null);
          yield this.hold(a, 'idle', 0.8, fire);
        } else { kit?.aim(a, null); douse(w); }
      }
      kit?.carry(a, false);
      a.say(this.line(LINES.out));
      const w = c.wrecks[0];
      if (this.alive(w)) {
        yield this.walk(a, this.beside(w, a.position, 1.1, -w.size.z * 0.3), 1.6, 6);
        yield this.hold(a, 'interact', 3.5, w.position);
      }
      return;
    }
    const w = c.wrecks[0];
    c.post = this.beside(w, a.position, 1, -0.3);
    yield this.walk(a, c.post, 3.2, 20);
    yield this.hold(a, 'interact', 3, w.position);
    yield this.hold(a, 'kneel', 5, w.position);
    yield this.hold(a, 'look_around', 1.5);
    yield this.hold(a, 'phone_call', 4, w.position);
    a.say(this.line(LINES.done));
    yield this.hold(a, 'idle', 1);
  }

  private *second(c: Call, a: Actor): Generator<Beat> {
    yield { dur: 1.3 };
    yield this.out(a, c);
    const w = c.wrecks[0];
    if (c.kind === 'firetruck') {
      const lead = c.post ?? at(w, 0, 0), post = this.beside(w, lead, 3.6, 0.5, lead);
      yield* second(c, a, w.position, post, {
        walk: (b, to, s, d, n) => this.walk(b, to, s, d, n), hold: (b, m, d, l) => this.hold(b, m, d, l), open: (p) => this.open(p), say: () => a.say(this.line(LINES.back)),
        fire: (p) => c.wrecks.map(engineOf).reduce((m, f) => (far(f, p) < far(m, p) ? f : m)),
      }, this.depot.outfit);
    } else {
      yield this.walk(a, this.beside(w, c.post ?? a.position, 1.1, 1.2, c.post ?? undefined), 3, 20);
      yield this.hold(a, 'kneel', 5, w.position);
      yield this.hold(a, 'look_around', 1.5);
    }
    a.play('hands_on_hips'); a.face(w.position);
    yield { dur: 60 };
  }
}
