import { queueOf, runway } from '../behavior/lane.ts';
import { cornerSpeed } from '../bugtraffic/corner.ts';
import { BIKE, type Edge, type Lane } from '../graph.ts';
import { goRound } from '../ncross/around.ts';
import { clamp, sample, wrap } from '../path.ts';
import type { Agent, Body, Sim, Trip as Order } from '../sim.ts';
import type { ChauffeurAsk, ChauffeurDrive } from './api.ts';
import type { Helm } from './hook.ts';
import { busAhead, isBus } from './buses.ts';
import { escape } from './escape.ts';
import { pullRoom, swingIn, type Berth, type Box, type Size } from './kerb.ts';
import { COST, cruise, GRIP, span, TURN_SECS } from './pace.ts';
import { committed, turnable, type Planner, type Trip } from './plan.ts';
import { drivable, moveTo } from './search.ts';
import { findTurn, fitTurn, type About } from './about.ts';
import { after, Playback, touch } from './turn.ts';

const P = sample(), Q = sample();
const ease = (u: number) => u * u * (3 - 2 * u);
const still = (b: Body) => b.vx * b.vx + b.vz * b.vz < 1;
const roams = (o: Agent) => !o.parked && !o.helm && (o.ambient || ((o.cruising || !!o.trip) && !o.trip?.urgent && !o.mood?.curb));
const thing = (b: Body) => b.kind === 'vehicle' || b.kind === 'crash';

export interface Owner {
  readonly sim: Sim;
  readonly planner: Planner;
  wave(a: Agent, secs: number): void;
  hold(b: Berth): () => void;
  drop(p: Pilot): void;
}

type Phase = 'brake' | 'turn' | 'drive' | 'wait' | 'over';

export class Pilot implements Helm {
  readonly a: Agent;
  readonly size: Size;
  readonly view: ChauffeurDrive;
  trip: Trip;
  private shown: Trip['plan'];
  private first: Trip;
  phase: Phase = 'drive';
  private o: Owner;
  private sim: Sim;
  private ask: ChauffeurAsk;
  private ref: unknown;
  private order: Order | null = null;
  private resolve!: (ok: boolean) => void;
  private release: () => void = () => {};
  private tail: number[] = [];
  private t = 0;
  private idle = 0;
  private best = Infinity;
  private since = 0;

  private from = 0; private to = 0; private run = 0; private len = 0;
  private docking = false;
  private checked = 0;
  private tries = 0;

  private mark: { o: Agent | null; b: Body; live: boolean; since: number; until: number; creep?: boolean; jump?: boolean } | null = null;
  private passed = -9;

  private turn: Playback | null = null;
  private waited = 0;
  private balked = 0;
  private rerouted = 0;
  private tried = -99;
  private trailed = 0;
  private shunned = 0;
  private near: Body[] = [];

  constructor(o: Owner, a: Agent, trip: Trip, ask: ChauffeurAsk, ref: unknown) {
    this.o = o; this.sim = o.sim; this.a = a; this.trip = trip; this.ask = ask; this.ref = ref;
    this.size = { hw: a.hw, hl: a.hl };
    const done = new Promise<boolean>((r) => (this.resolve = r));
    const self = this;
    this.shown = trip.plan;
    this.first = trip;
    this.view = { get plan() { return self.shown; }, done, left: () => this.remaining() };
  }

  begin() {
    const a = this.a;
    a.helm = this;
    this.release = this.o.hold(this.trip.berth);
    this.measure();
    if (this.trip.plan.turns) {
      this.phase = 'brake';
      this.order = this.place(a.lane, a.s, [a.lane.edge], { lane: a.lane, s: a.lane.len, dist: 0 });
      this.centre();
      if ((this.trip.on ?? 0) > 8) this.sweep(0, this.trip.on!);
    } else this.follow();
  }

  private place(lane: Lane, s: number, edges: Edge[], goal: Order['goal']): Order {
    const a = this.a, b = this.trip.berth.stop;
    this.order = null;
    this.sim.setTrip(a, { edges, start: { lane, s, dist: 0 }, goal, cost: 0 }, b.x, b.z, () => { if (this.order && a.trip !== this.order && this.phase !== 'over') this.lost(); });
    a.honkAt = Infinity; a.nerve = 1; a.think = 0;
    return (this.order = a.trip!);
  }

  private follow(hold = false) {
    const a = this.a, t = this.trip, b = t.berth;
    this.phase = 'drive'; this.docking = false; this.mark = null; this.best = Infinity; this.since = 0;
    a.passing = null;
    this.place(t.start, t.s, t.edges, { lane: b.lane, s: b.s, dist: 0 });
    this.centre();
    this.measure();
    this.whole = this.left();
    this.skew = Math.max(0, (t === this.first ? t.plan.seconds - (t.plan.turns ? TURN_SECS : 0) : this.due(this.whole)) - this.due(this.whole));
    this.tight = false;
    if (hold) return;
    if (Math.abs(a.shift) > 0.05) this.sweep(0, this.pullOut());
    else this.sweep(0, 1);
    if (this.tight && a.v < 3 && !a.lane.src && this.left() > 30) this.wriggle();
  }

  private centre() {
    const a = this.a;
    if (!a.rounding && !a.glide) seat(this.sim, a, a.x, a.z, a.yaw);
    this.from = this.to = a.shift; this.len = 0;
  }

  private tight = false;
  private boxes: Box[] = [];

  private standing(r: number) {
    const a = this.a, out = this.o.planner.kerbs.ground.parked(a.x, a.z, r, (this.boxes.length = 0, this.boxes));
    return out.filter((b) => b.ref !== this.ref && !(Math.abs((b.y ?? a.y) - a.y) > 4));
  }

  private pullOut() {
    const a = this.a, off = Math.abs(a.shift), sg = Math.sign(a.shift);
    let len = clamp(off * 4 + 4, 8, 18);
    a.lane.path.at(a.s, P);
    for (const b of this.standing(25)) {
      const rx = b.x - P.x, rz = b.z - P.z, lon = rx * P.dx + rz * P.dz, lat = (rz * P.dx - rx * P.dz) * sg;
      const co = Math.abs(b.dx * P.dx + b.dz * P.dz), sn = Math.abs(b.dx * P.dz - b.dz * P.dx), hl = co * b.hl + sn * b.hw, hw = sn * b.hl + co * b.hw;
      if (lon <= 0 || lat - hw > off + a.hw + 0.2) continue;
      const need = lat - hw - a.hw - 0.35, gap = lon - hl - a.hl;
      if (need >= off) continue;
      if (need < 0) { if (gap < pullRoom(off) && lat + hw > off - a.hw) this.tight = true; continue; }
      let u = 0.05;
      while (u < 1 && off * (1 - ease(u)) > need) u += 0.05;
      const fit = (gap + 0.3) / u;
      if (fit < Math.max(4, off * 1.8) && gap < pullRoom(off)) this.tight = true;
      len = Math.min(len, Math.max(4, fit));
    }
    return len;
  }

  private escapes = 0;
  private wriggled = -99;
  private escaping = false;
  private misses = 0;
  private from0 = 0;

  private wriggle(only?: number) {
    const a = this.a, sim = this.sim, l = a.lane, e = l.edge, K = this.o.planner.kerbs;
    if (this.escapes > 2 || this.misses > 3 || sim.time - this.wriggled < 3 || l.src || a.held.length || e.internal) return false;
    this.wriggled = sim.time;
    l.path.at(a.s, P);
    const { x: x0, z: z0, dx: fx, dz: fz } = P;
    const list: Box[] = this.standing(35);
    sim.around(a.x, a.z, 30, (o) => { if (o !== a && !o.dead && o.v < 1.5 && !list.some((b) => Math.abs(b.x - o.x) < 0.5 && Math.abs(b.z - o.z) < 0.5)) list.push({ x: o.x, z: o.z, dx: o.dx, dz: o.dz, hw: o.hw, hl: o.hl }); });
    const outer = e.lanes[e.lanes.length - 1], far = e.rev && drivable(e.rev) ? e.rev.lanes[e.rev.lanes.length - 1] : null;
    const right = outer.lat + K.edge(outer, (a.s / l.len) * outer.len, 1) - l.lat;
    const leftEdge = (far ? -(far.lat + K.edge(far, far.path.project(x0, z0).s, 1)) : e.lanes[0].lat - K.edge(e.lanes[0], (a.s / l.len) * e.lanes[0].len, -1)) - l.lat;
    const here = (a.z - z0) * fx - (a.x - x0) * fz, hi = Math.max(right, here + a.hw) + 0.15, lo = Math.min(leftEdge, here - a.hw) - 0.15;
    const touching = list.filter((b) => touch(a.x, a.z, a.dx, a.dz, a.hw + 0.15, a.hl + 0.15, b));
    const clear = (x: number, z: number, dx: number, dz: number) => {
      const lat = (z - z0) * fx - (x - x0) * fz, ex = Math.abs(dz * fx - dx * fz) * a.hl + Math.abs(dx * fx + dz * fz) * a.hw;
      if (lat + ex > hi || lat - ex < lo) return false;
      for (const b of list) {
        if (touching.includes(b)) { if (touch(x, z, dx, dz, a.hw - 0.1, a.hl - 0.1, b) && Math.hypot(x - b.x, z - b.z) < Math.hypot(a.x - b.x, a.z - b.z)) return false; continue; }
        if (touch(x, z, dx, dz, a.hw + 0.12, a.hl + 0.15, b)) return false;
      }
      return true;
    };
    for (const to of only === undefined ? [0, -1.5, 1.2, -3] : [only]) {
      if (to + a.hw > right || to - a.hw < leftEdge) continue;
      const m = escape(a.x, a.z, a.yaw, x0 - fz * to, z0 + fx * to, fx, fz, a.hl, clear);
      if (!m) continue;
      const end = m.poses[m.poses.length - 1];
      const onto = this.laneAt(end.x, end.z);
      if (!onto) continue;
      this.escapes++;
      this.from0 = Math.max(0, a.trip?.i ?? 0);
      this.escaping = true;
      this.onto = onto;
      this.order = null; a.trip = null;
      sim.helmOps.free(a);
      sim.life.ops.enlist(a, false);
      this.mark = null; a.passing = null; this.len = 0;
      a.plan = []; a.v = 0; a.acc = 0; a.shift = 0.01; a.shiftGoal = 0.01; a.indicator = here > 0 ? 'left' : 'right'; a.wait = 'none';
      this.turn = new Playback(m);
      this.phase = 'turn';
      this.misses = 0;
      return true;
    }
    this.misses++;
    return false;
  }

  private laneAt(x: number, z: number) {
    const E = this.trip.edges, i0 = Math.max(0, this.a.trip?.i ?? 0);
    for (let i = i0; i < Math.min(E.length, i0 + 6); i++) {
      const ls = E[i].lanes, l = ls[Math.min(this.a.lane.index, ls.length - 1)], h = l.path.project(x, z);
      if (h.dist < 6 && h.s > 0.01 && h.s < l.len - 0.01) return l;
    }
    return null;
  }

  private measure() {
    const { edges, berth } = this.trip, n = edges.length;
    this.tail = new Array(n).fill(0);
    let d = berth.s;
    for (let i = n - 2; i >= 0; i--) {
      const l = edges[i].lanes[0], m = edges[i + 1].lanes[0];
      l.path.at(l.len, P); m.path.at(0, Q);
      d += Math.hypot(Q.x - P.x, Q.z - P.z);
      this.tail[i] = d;
      d += l.len;
    }
  }


  cruise(e: Edge) { return Math.min(this.a.h.top, cruise(e)); }

  left() {
    const a = this.a, t = a.trip;
    if (!t) return 0;
    if (this.phase === 'brake') return Math.max(0, this.brakeAt - a.s);
    const n = t.edges.length - 1, b = this.trip.berth;
    if (t.i >= n) return Math.max(0, (b.s / b.lane.len) * a.lane.len - a.s);
    let d = a.lane.len - a.s, i = t.i;
    if (i >= 0 && !a.lane.src) return d + this.tail[i];
    for (const l of a.plan) {
      if (!l.src && ++i >= 0) return i >= n ? d + (b.s / b.lane.len) * l.len : d + l.len + this.tail[i];
      d += l.len;
    }
    return d + (i + 1 >= n ? b.s : 0);
  }
  private brakeAt = Infinity;

  private remaining() {
    const p = this.trip.plan;
    if (this.phase === 'wait' || this.phase === 'over') return { metres: 0, seconds: 0 };
    if (this.phase !== 'drive') return { metres: p.metres, seconds: Math.max(1, p.seconds - this.t) };
    const m = this.left();
    return { metres: m, seconds: Math.max(0.5, this.due(m) + this.skew * Math.min(1, m / Math.max(1, this.whole))) };
  }

  private due(m: number) {
    const p = this.trip.plan, M = this.trip.marks, n = M.length - 1, k = this.a.trip?.i ?? 0, i = clamp(k, 0, n), e = this.trip.edges[i], a = this.a, L = this.trip.load ?? 1;
    const on = k < 0 ? Math.max(0, m - this.tail[0]) : Math.max(0, a.lane.len - a.s);
    return (i === n ? span(e, m) * L : p.seconds - M[i] + span(e, on) * L) + COST.ends * 0.6 * Math.min(1, m / 30);
  }
  private skew = 0;
  private whole = 1;

  link(lane: Lane, usual: Lane): Lane {
    const b = this.trip.berth, t = this.a.trip;
    if (!t || usual.edge !== b.lane.edge || usual.dst === b.lane || this.phase !== 'drive') return usual;
    if (t.edges.indexOf(lane.edge, Math.max(0, t.i)) !== t.edges.length - 2) return usual;
    if (b.s > 90 || Math.abs(usual.dst!.index - b.lane.index) > 1) return usual;
    return this.sim.g.linkTo(lane, b.lane, usual.move!);
  }

  step(dt: number) {
    const a = this.a;
    if (this.phase === 'over') return false;
    try { return this.advance(dt); } catch (e) {
      console.warn('[traffic] chauffeur', e);
      this.giveUp();
      return true;
    }
  }

  private advance(dt: number) {
    const a = this.a;
    this.t += dt;
    if (this.phase === 'wait') {
      if (a.ambient || a.trip || !a.parked) { this.lost(); return false; }
      a.v = 0; a.wait = 'held';
      return true;
    }
    if (this.phase === 'turn') { this.turning(dt); return true; }
    if (a.trip !== this.order) { this.lost(); return false; }
    a.shiftGoal = this.aim();
    if (this.phase === 'brake') {
      if (this.brakeAt === Infinity) this.brakeAt = Math.min(a.lane.len, a.s + Math.max(this.trip.on ?? 0, (a.v * a.v) / 10));
      if ((a.v < 0.6 && this.brakeAt - a.s < 2) || a.still > 1.5) this.startTurn(dt);
      return this.phase === ('turn' as Phase);
    }
    const left = this.left();
    if (left < 0.4 && (a.v < 2.5 || left < 0.1)) {
      if (a.lane.edge === this.trip.berth.lane.edge) this.arrive(); else this.ended();
      return true;
    }
    if (left < this.best - 3) { this.best = left; this.since = 0; } else this.since += dt;
    this.idle = a.v < 0.8 ? this.idle + dt : 0;
    if (a.v > 6) this.misses = 0;
    return false;
  }

  private top = 0;
  private readonly limit = (d: number, v: number) => { if (v < this.top) this.top = Math.min(this.top, Math.sqrt(v * v + 1.4 * this.a.h.dec * Math.max(0, d - this.a.v * 0.4))); };

  private bends() {
    const a = this.a, sim = this.sim, ck = GRIP * (0.5 + sim.speedK / 2), look = Math.max(40, (a.v * a.v) / 4 + 20);
    this.top = this.cruise(a.lane.edge);
    let d = -a.s, l: Lane | undefined = a.lane;
    for (let k = -1; l && d < Math.min(look, 120); l = a.plan[++k]) {
      if (l.src) {
        this.limit(d, l.vmax * ck);
        cornerSpeed(l, d, ck, this.limit);
        if (d > 0) this.limit(d + l.len, this.cruise(l.edge));
      } else for (const b of sim.g.bendsOf(l)) if (d + b.s > -2 && d + b.s < look) this.limit(d + b.s - 2, b.v * ck);
      d += l.len;
    }
    if (a.rounding) cornerSpeed(a.rounding.link, 0, ck, this.limit);
    if (Math.abs(a.ox) + Math.abs(a.oz) > 6) this.limit(0, 6);
    return this.top;
  }

  pace(v0: number, _raw: number, room: number) {
    const a = this.a;
    if (this.phase === 'brake') return this.brakeAt - a.s < 1.2 ? 0 : Math.min(v0, 7);
    const left = this.left(), b = this.trip.berth, by = left < 80 ? Math.abs(this.across(left)) : Math.abs(b.off);
    v0 = Math.min(this.bends(), room);
    if (left < 150) v0 = Math.min(v0, Math.sqrt(1.4 * a.h.dec * Math.max(0, left - 0.3 - a.v * 0.4)));
    if (left < 4) v0 = Math.max(v0, 1);
    if (by > 0.5) {
      const into = swingIn(by), d = left - into, v = clamp(9 - by * 1.3, 4.5, 8);
      v0 = Math.min(v0, Math.sqrt(v * v + 5 * Math.max(0, d)));
    }
    if (this.mark?.creep) v0 = Math.min(v0, 3);
    else if (this.mark?.jump) v0 = Math.min(v0, 11);
    if (left < 30) v0 = Math.min(v0, Math.max(1.2, Math.sqrt(5.5 * Math.max(0, left - 0.3))));
    if (this.len > 0 && !this.docking) {
      const slope = (1.5 * Math.abs(this.to - this.from)) / this.len;
      if (slope > 0.12) v0 = Math.min(v0, Math.max(4, 3.2 / slope));
    }
    return v0;
  }

  private sweep(to: number, len: number) {
    const a = this.a;
    this.from = a.shift; this.to = to; this.run = 0; this.len = Math.abs(to - a.shift) < 0.01 ? 0 : Math.max(1, len);
    a.shiftGoal = this.len > 0 ? to : a.shift;
  }

  aim() { return this.len > 0 ? this.to : this.a.shift; }

  sideAt(d: number) { return this.len > 0 ? this.from + (this.to - this.from) * ease(Math.min(1, (this.run + Math.max(0, d)) / this.len)) : this.a.shift; }

  slide(ds: number, _dt: number) {
    const a = this.a;
    a.shiftV = 0;
    a.shiftGoal = a.shift;
    if (this.phase === 'drive' && !this.docking && !this.mark) {
      const left = this.left();
      if (left < 40 && !a.lane.src && left <= swingIn(this.across(left)) + 0.5) this.dock(left);
    }
    if (this.len <= 0) { if (!a.glide) a.slope = 0; return; }
    if (ds <= 0) return;
    if (!this.docking && a.flanked > this.sim.time && a.flank * (this.to - a.shift) > 0) return;
    this.run = Math.min(this.len, this.run + ds);
    const u = this.run / this.len;
    a.shift = this.from + (this.to - this.from) * ease(u);
    if (!a.glide) a.slope = u < 1 ? ((this.to - this.from) * 6 * u * (1 - u)) / this.len : 0;
    a.shiftGoal = a.shift;
    if (u >= 1) this.len = 0;
  }

  private across(left: number) {
    const b = this.trip.berth;
    this.sim.life.ops.ahead(this.a, left, Q);
    return (b.stop.z - Q.z) * Q.dx - (b.stop.x - Q.x) * Q.dz;
  }

  private dock(left: number) {
    const a = this.a;
    if (a.glide) { a.shift += a.glide; this.sim.life.ops.glide(a, 0, 1); }
    const off = this.across(left);
    this.docking = true;
    this.sweep(off, Math.max(3, left - 0.5));
    a.shiftGoal = a.shift;
    if (Math.abs(off - a.shift) > 0.5) { a.blink = off > a.shift ? 'right' : 'left'; a.blinkUntil = this.sim.time + 6; }
  }

  ended() {
    if (this.phase === 'brake') { this.startTurn(0); return; }
    const a = this.a, b = this.trip.berth.stop;
    if (Math.hypot(b.x - a.x, b.z - a.z) < 40) { this.arrive(); return; }
    a.trip = this.order = null;
    if (++this.astray > 2) this.giveUp(); else this.noTurn();
  }
  private astray = 0;

  private arrive() {
    const a = this.a;
    this.order = null; a.trip = null;
    this.phase = 'wait'; this.mark = null; this.len = 0;
    a.slope = 0; a.stuck = a.still = 0; a.wait = 'held';
    this.sim.helmOps.park(a);
    if (Math.abs(a.shift) > a.hw * 2 + 0.1) this.sim.life.ops.enlist(a, false);
    this.resolve(true);
  }

  end(ok = false) {
    if (this.phase === 'over') return;
    const a = this.a, was = this.phase;
    this.phase = 'over';
    if (a.helm === this) a.helm = null;
    this.o.drop(this);
    try {
      this.release();
      if (!a.dead) {
        if (was === 'turn' || was === 'wait') this.rejoin();
        if (a.trip === this.order) a.trip = null;
        a.passing = null; a.slope = 0; a.honkAt = 0;
        if (Math.abs(a.shift) > 0.05 && !a.parked) { this.sim.life.ops.glide(a, a.shift + a.glide, 14); a.shift = a.shiftGoal = 0; }
      }
    } finally {
      this.order = null;
      this.resolve(ok);
    }
  }

  gone() { this.end(false); }
  private lost() { this.end(false); }

  private rejoin() {
    const a = this.a, ops = this.sim.life.ops, { x, z, yaw } = a;
    if (this.turn) {
      const l = this.trip.start;
      ops.enlist(a, false);
      a.lane = l; a.s = l.path.project(x, z).s; a.prev = a.prev2 = null; a.plan = []; a.rounding = null;
      this.turn = null;
    }
    if (!queueOf(a.lane).includes(a)) ops.enlist(a, true);
    seat(this.sim, a, x, z, yaw);
    this.from = this.to = a.shift; this.len = 0;
  }


  private onto: Lane | null = null;
  private planned: About | null = null;

  private busy(secs: number) {
    const a = this.a;
    let hit = false;
    this.sim.around(a.x, a.z, 90, (o) => {
      if (hit || o === a || o.dead || o.parked || Math.abs(o.y - a.y) > 4) return;
      const rx = o.x - a.x, rz = o.z - a.z, d = Math.hypot(rx, rz);
      if (d < 9 && o.v > 0.5) { hit = true; return; }
      if (o.v < 1 || Math.abs(o.dx * a.dx + o.dz * a.dz) < 0.6) return;
      const toward = -(rx * o.dx + rz * o.dz), lat = Math.abs(rz * a.dx - rx * a.dz);
      if (toward > 0 && lat < a.lane.edge.width && toward / o.v < secs) hit = true;
    });
    if (hit) return true;
    for (const b of this.sim.life.ops.bodies(a.x, a.z, 80, this.near)) {
      if (!thing(b) || still(b)) continue;
      const rx = b.x - a.x, rz = b.z - a.z, v = Math.hypot(b.vx, b.vz), toward = -(rx * b.vx + rz * b.vz) / v;
      if (toward > 0 && Math.abs(rz * a.dx - rx * a.dz) < a.lane.edge.width && toward / v < secs) return true;
    }
    return false;
  }

  private startTurn(dt: number) {
    const a = this.a, K = this.o.planner.kerbs;
    if (!this.planned) {
      this.planned = findTurn(K, a.lane, a.x, a.z, a.yaw, this.size, 0, this.ref, 50);
      if (!this.planned) { this.noTurn(); return; }
      if (this.planned.on > 0.5) { this.brakeAt = Math.min(a.lane.len, a.s + this.planned.on); this.sweep(0, Math.max(6, this.planned.on)); return; }
    }
    const m = this.planned.m;
    this.waited += dt;
    if (this.waited < 4 && this.busy(Math.min(4, m.secs * 0.5))) return;
    if (this.planned.on > 0.5) {
      const f = fitTurn(K, a.lane, a.x, a.z, a.yaw, this.size, this.ref);
      if (!f) { this.noTurn(); return; }
      this.planned = { ...this.planned, ...f };
    }
    this.onto = this.planned.onto;
    this.order = null; a.trip = null;
    this.sim.helmOps.free(a);
    this.sim.life.ops.enlist(a, false);
    a.plan = []; a.v = 0; a.acc = 0; a.shift = 0.01; a.shiftGoal = 0.01; a.indicator = 'left'; a.wait = 'none';
    this.turn = new Playback(this.planned.m);
    this.phase = 'turn';
  }

  private noTurn() {
    const a = this.a;
    this.brakeAt = Infinity; this.planned = null;
    const t = this.o.planner.plan({ ...this.ask, from: [a.x, a.z], yaw: a.yaw }, this.size, this.sim.time, committed(a), undefined, true);
    if (!t) { this.giveUp(); return; }
    this.adopt(t);
    this.follow();
  }

  private adopt(t: Trip) {
    this.release();
    this.trip = t;
    if (t.berth.stop !== this.shown.stop) this.shown = { ...this.shown, stop: t.berth.stop };
    this.release = this.o.hold(t.berth);
    this.measure();
  }

  private turning(dt: number) {
    const a = this.a, T = this.turn!;
    const q = T.ahead(1.2), dx = -Math.sin(q.yaw), dz = -Math.cos(q.yaw);
    let blocked = false, by: Agent | null = null;
    this.sim.around(q.x, q.z, 12, (o) => { if (o !== a && !o.dead && touch(q.x, q.z, dx, dz, a.hw, a.hl, o)) { blocked = true; by = o; } });
    for (const b of this.sim.life.ops.bodies(q.x, q.z, 12, this.near)) if (b.ref !== this.ref && touch(q.x, q.z, dx, dz, a.hw + 0.1, a.hl + 0.2, b) && !touch(a.x, a.z, a.dx, a.dz, a.hw, a.hl, b)) blocked = true;
    this.balked = blocked ? this.balked + dt : 0;
    if (this.balked > 2 && this.sim.time > this.refit) {
      this.refit = this.sim.time + 2;
      if (this.rework()) return;
      if (by) this.letBy = by;
    }
    if (this.letBy && (this.letBy.dead || Math.hypot(this.letBy.x - a.x, this.letBy.z - a.z) > 15)) this.letBy = null;
    this.sim.around(a.x, a.z, 45, (o) => {
      if (o === a || !o.ambient || o.held.length || o === this.letBy) return;
      const rx = a.x - o.x, rz = a.z - o.z, lon = rx * o.dx + rz * o.dz;
      if (lon > 0 && lon < 16 + o.v * 1.5 && Math.abs(rz * o.dx - rx * o.dz) < Math.max(6, a.lane.edge.width / 2 + 2)) o.halt = Math.max(o.halt, this.sim.time + 0.3);
    });
    if (this.balked > 40) { this.giveUp(); return; }
    T.step(dt, !blocked);
    const p = T.at;
    a.x = p.x; a.z = p.z; a.yaw = a.yawBody = p.yaw; a.dx = -Math.sin(p.yaw); a.dz = -Math.cos(p.yaw);
    a.v = T.v * p.dir; a.wait = blocked ? 'blocked' : 'none'; a.acc = 0;
    if (!T.done) return;
    const v = T.v;
    this.balked = 0; this.letBy = null; this.reworks = 0;
    if (this.onto) this.trip = { ...this.trip, start: this.onto };
    if (this.escaping && this.onto) {
      const i = Math.max(0, this.trip.edges.indexOf(this.onto.edge, this.from0));
      this.trip = { ...this.trip, edges: this.trip.edges.slice(i), marks: this.trip.marks.slice(i), plan: { ...this.trip.plan, turns: false } };
      this.escaping = false;
    }
    this.rejoin();
    this.trip = { ...this.trip, s: a.s, k: -1 };
    this.brakeAt = Infinity; this.planned = null;
    a.v = v; a.indicator = null; a.still = a.stuck = 0;
    const M = this.after;
    this.after = null;
    this.follow(!!M);
    if (M) { this.mark = { ...M, since: this.sim.time, until: this.sim.time + 14 }; a.passing = M.b; this.sweep(a.shift, 1); }
  }

  private refit = 0;
  private reworks = 0;
  private letBy: Agent | null = null;

  private rework() {
    if (this.escaping || this.reworks > 2) return false;
    const a = this.a, more: Box[] = [...this.standing(25)];
    this.sim.around(a.x, a.z, 25, (o) => { if (o !== a && !o.dead) more.push({ x: o.x, z: o.z, dx: o.dx, dz: o.dz, hw: o.hw + 0.2, hl: o.hl + 0.4 }); });
    for (const b of this.sim.life.ops.bodies(a.x, a.z, 25, this.near)) if (b.ref !== this.ref) more.push({ x: b.x, z: b.z, dx: b.dx, dz: b.dz, hw: b.hw + 0.3, hl: b.hl + 0.4 });
    this.reworks++;
    for (const by of [0, 2, 5, 8]) {
      const lead = this.turn!.retrace(by), q = lead[lead.length - 1];
      if (by && q.d < 1) continue;
      if (lead.slice(1).some((p) => more.some((b) => touch(p.x, p.z, -Math.sin(p.yaw), -Math.cos(p.yaw), a.hw + 0.1, a.hl + 0.1, b) && !touch(a.x, a.z, a.dx, a.dz, a.hw + 0.1, a.hl + 0.1, b)))) break;
      const f = fitTurn(this.o.planner.kerbs, a.lane, q.x, q.z, q.yaw, this.size, this.ref, undefined, more);
      if (!f) continue;
      this.onto = f.onto;
      this.turn = new Playback(after(lead, f.m));
      this.balked = 0;
      return true;
    }
    return false;
  }

  private giveUp() {
    const a = this.a;
    this.end(false);
    this.sim.helmOps.park(a);
  }


  decide(raw: number) {
    const a = this.a, sim = this.sim, t = a.trip;
    if (!t || this.phase !== 'drive') return;
    const left = this.left(), l = a.lane, e = l.edge, now = sim.time;
    this.waveOn();
    if (this.mark) this.passing(left);
    else if (a.passing) {
      if (a.passing.kind === 'player') {
        const b = a.passing, lon = (b.x - a.x) * a.dx + (b.z - a.z) * a.dz;
        a.shiftGoal = this.to;
        if (lon < -(a.hl + 2) || (a.lane.src && a.lane.group && !e.from.minor) || this.idle > 8) { a.passing = null; a.shiftGoal = 0; }
        else goRound(sim, a);
        this.heed();
      }
      else a.passing = null;
    }

    if (!this.docking && left < 110 && now > this.checked) { this.checked = now + 1; this.recheck(left); }

    if (this.idle > 2.5 && left < 35 && !this.docking) {
      if (left < 14 || this.idle > 6) { if (this.settleHere() || this.idle > 10) { this.arrive(); return; } }
    }
    if (this.docking) { if (this.idle > (left < 4 ? 0.6 : a.blocker?.kind === 'player' ? 1.5 : 3)) this.arrive(); return; }
    if (a.wait === 'ped' && !this.mark && !a.passing) {
      goRound(sim, a);
      if (a.passing) this.heed();
      else if (this.idle > 7 && a.blocker?.kind === 'ped' && still(a.blocker) && !a.glide && left > 25) this.creep(a.blocker);
    }

    const free = !l.src && !a.held.length;
    let bus = a.scanGap < 40 && a.blocker && isBus(a.blocker) ? a.blocker : null;
    if (!bus && a.v < 9 && !l.src && (a.leader || a.blocker)) { l.path.at(a.s, P); bus = busAhead(sim.bodies, P.x, P.z, P.dx, P.dz, 55); }
    if (bus && isBus(bus) && a.v < 9) this.trailed += 0.25; else this.trailed = Math.max(0, this.trailed - 0.1);
    if (bus && isBus(bus) && free && !this.mark && this.idle > (bus.dwelling ? 1.5 : 3) && still(bus) && left > 80 && now - this.passed > 2 && this.jump(bus)) return;
    if (this.trailed > 4 && free && !this.mark && now > this.shunned && left > 250) {
      this.shunned = now + 10;
      const i = Math.max(0, t.i), here = { ...this.trip, edges: t.edges.slice(i), start: l, s: a.s, plan: { ...this.trip.plan, ...this.remaining(), turns: false } };
      const alt = this.o.planner.shun(here, { ...this.ask, from: [a.x, a.z], yaw: a.yaw }, this.size, sim.bodies, committed(a));
      if (alt !== here) { this.adopt(alt); this.follow(); this.trailed = 0; return; }
    }
    if (free && this.idle > 1.8 && left > 30) {
      const b = a.scanGap < 8 ? a.blocker : null, o = a.leader;
      const fixed = b ? thing(b) && still(b) && (!b.ai || (!!b.dwelling && this.idle > 4)) : !!o && (o.parked || !!o.mood?.resting) && Math.hypot(o.x - a.x, o.z - a.z) < 14;
      if (fixed && (this.idle > 3.5 || Math.abs(a.shift) > 0.5 || this.mark) && this.wriggle()) return;
    }
    if (free && !this.mark && !a.passing && this.recovering()) return;
    if (free && !this.mark && !a.passing) {
      const o = a.leader, b = a.scanGap < 45 ? a.blocker : null, v0 = this.cruise(e);
      const parkedBody = !!b && thing(b) && still(b) && (!b.ai || b.dwelling || this.idle > 1.5 || !sim.clearance?.queued(b));
      const slowBody = !!b && !parkedBody && b.kind === 'vehicle' && !!b.ai && !b.siren && b.dx * a.dx + b.dz * a.dz > 0.9 && Math.hypot(b.vx, b.vz) < v0 * 0.6;
      const slow = !!o && raw < 60 && o.v < v0 * 0.8 && (o.v < 1 ? o.parked || o.wait === 'blocked' || o.wait === 'held' || this.idle > 1.2 || o.cls === BIKE || !sim.helmOps.validQueue(a) || raw > 15 : true);
      const multi = e.lanes.length > 1;
      let moved = false;
      if (multi && a.glide === 0) moved = this.lanes(t, raw, left, slow || parkedBody);
      if (!moved && a.glide === 0 && (this.len === 0 || (this.to === 0 && this.idle > 0.5)) && now - this.passed > 1.5 && left > (parkedBody && this.idle > 3 ? 25 : 45)) {
        if (parkedBody && (!multi || this.idle > 1)) this.pass(b!, null);
        else if (slow && o && (!multi || this.idle > 2.5 || (o.v < 1 && this.idle > 1))) this.pass(null, o);
        else if (slowBody && !multi) this.pass(b!, null);
      }
    }
    const queued = a.leader && (a.leader.atLight || a.leader.wait === 'red' || sim.helmOps.validQueue(a) || a.wait === 'ped');
    const patient = queued || a.wait === 'ped' || a.wait === 'yield' || !!a.blocker?.ai;
    if (this.since > (patient ? 70 : 50) || this.idle > (patient ? 55 : 35)) {
      if (Math.hypot(this.trip.berth.stop.x - a.x, this.trip.berth.stop.z - a.z) < 70) this.arrive(); else this.giveUp();
    }
  }

  private heed() {
    const a = this.a;
    if (Math.abs(a.shiftGoal - this.to) > 0.05) this.sweep(a.shiftGoal, a.passing ? 6 : 12);
  }

  private waveOn() {
    const a = this.a;
    let o = a.leader;
    for (let i = 0; o && i < 8; i++, o = o.leader) {
      if (!roams(o)) break;
      if (Math.hypot(o.x - a.x, o.z - a.z) > 90) break;
      this.o.wave(o, 3);
    }
    let head: Agent = a;
    for (let i = 0; head.leader && i < 8 && roams(head.leader); i++) head = head.leader;
    const g = head.queued;
    if (g && this.idle > 1.5 && head.wait === 'yield') { g.claim = head; g.claimUntil = this.sim.time + 1.5; }
    let d = -a.s, n = 0;
    for (let k = -1; k < a.plan.length && d < 160 && n < 12; k++) {
      const l = k < 0 ? a.lane : a.plan[k], q = queueOf(l);
      for (let j = q.length - 1; j >= 0 && n < 12; j--) {
        const c = q[j];
        if (c === a || d + c.s < 0 || c.parked) continue;
        if (roams(c) && c.cls !== BIKE) { this.o.wave(c, 3); n++; }
      }
      d += l.len;
    }
  }

  private recovering() {
    const a = this.a, sim = this.sim;
    if (this.idle < 5) return false;
    if (a.wait === 'ped') return false;
    const o = a.leader;
    if (this.idle > 10 && o && o.ambient && o.v < 0.5 && !sim.host.visible(o.x, o.z) && Math.hypot(o.x - sim.focus.x, o.z - sim.focus.z) > 60) { sim.way.despawn(o); return true; }
    if (this.idle > 7 && a.push <= 0 && (a.seen || a.wait === 'yield')) { a.push = 3; }
    if (this.idle > (a.blocker ? 8 : 12) && this.rerouted < 2 && sim.time - this.tried > 3 && a.trip) {
      this.tried = sim.time;
      const t = a.trip, next = t.edges[t.i + 1], was = this.left(), e = a.lane.edge;
      if (next && was > 80) {
        const ask = { ...this.ask, from: [a.x, a.z] as [number, number], yaw: a.yaw }, avoid = new Map([[next, 300]]);
        const b = a.blocker, dead = b ? thing(b) && !b.ai && !b.player : !!o && (o.parked || !!o.mood?.resting);
        const late = dead && this.idle > 11, here = a.scanGap < a.lane.len - a.s - 5 || (!!o && o.lane.edge === e && o.s < o.lane.len - 25);
        const alt = here ? null : this.o.planner.plan(ask, this.size, sim.time, committed(a), avoid, true);
        if (alt && alt.edges[1] !== next && alt.plan.metres < was * (late ? 1.6 : 1.1) + (late ? 300 : 40)) { this.rerouted++; this.adopt(alt); this.follow(); this.idle = 0; return true; }
        if (turnable(e) && (late || (here && dead && this.idle > 10) || this.idle > 30)) {
          const f = fitTurn(this.o.planner.kerbs, a.lane, a.x, a.z, a.yaw, this.size, this.ref);
          avoid.set(e, 300);
          const back = f && this.o.planner.plan(ask, this.size, sim.time, { lane: f.onto, s: f.onto.path.project(a.x, a.z).s, k: -1, lead: 0, v: 0 }, avoid, true);
          if (back && back.plan.metres < (late ? was * 2 + 1000 : was * 1.4 + 150)) {
            this.rerouted++;
            this.adopt({ ...back, on: 0, plan: { ...back.plan, turns: true } });
            this.phase = 'brake'; this.brakeAt = a.s; this.planned = { ...f, on: 0, x: a.x, z: a.z }; this.waited = 0; this.idle = 0;
            this.place(a.lane, a.s, [e], { lane: a.lane, s: a.lane.len, dist: 0 });
            return true;
          }
        }
      }
    }
    return false;
  }

  private lanes(t: Order, raw: number, left: number, slow: boolean) {
    const a = this.a, sim = this.sim, ops = sim.life.ops, l = a.lane, ls = l.edge.lanes, b = this.trip.berth;
    let want = t.i === t.edges.length - 1 || (left < 120 && b.lane.edge === l.edge) ? b.lane : sim.helmOps.tripLane(a, l, t.edges, t.i);
    if (want.edge !== l.edge) want = l;
    if (left < 130 && t.i < t.edges.length - 1 && this.straightOn(t)) want = b.stop.side > 0 ? ls[ls.length - 1] : ls[0];
    const room = this.runway(150);
    const go = (to: Lane, slack: number) => {
      if (!ops.moveTo(a, to, slack)) return false;
      ops.glide(a, a.glide, clamp(a.v * 1.5, 10, 30) * clamp(Math.abs(a.glide) / 3.3, 0.6, 1.2));
      this.from = this.to = 0; this.len = 0;
      return true;
    };
    if (want !== l) {
      const to = ls[l.index + Math.sign(want.index - l.index)];
      const urgent = room < 70 || left < 90;
      if (!urgent && sim.time - a.changedAt < 3) return false;
      if (!urgent && this.load(to) < 12 && this.load(l) > 30) return false;
      return go(to, urgent ? 0.6 : 0.9);
    }
    if (!slow || sim.time - a.changedAt < 2 || room < 25 || left < 50) return false;
    const mine = this.load(l);
    let pick: Lane | null = null, top = mine + 15;
    for (const to of [ls[l.index - 1], ls[l.index + 1]]) {
      if (!to || !this.serves(to, t, room)) continue;
      const c = this.load(to);
      if (c > top) { top = c; pick = to; }
    }
    return !!pick && raw < 60 && go(pick, 0.7);
  }

  private runway(max: number) {
    const a = this.a;
    let d = runway(a, max), l = a.plan[a.plan.length - 1] ?? a.lane;
    if (d > max || l.src || a.trip?.edges[a.trip.edges.length - 1] !== l.edge) return d;
    for (let i = 0; i < 8 && d < max; i++) {
      const e = l.edge;
      if (e.to.group && !e.to.minor) break;
      const m = e.moves.find((q) => q.turn === 'straight' && drivable(q.to));
      if (!m) break;
      l = m.to.lanes[0]; d += m.to.center.len;
    }
    return d;
  }

  private straightOn(t: Order) {
    for (let i = t.i; i < t.edges.length - 1; i++) if (moveTo(t.edges[i], t.edges[i + 1])?.turn !== 'straight') return false;
    return true;
  }

  private serves(to: Lane, t: Order, room: number) {
    let l = to;
    for (let i = t.i; i < t.edges.length - 1 && i < t.i + 8; i++) {
      const m = moveTo(t.edges[i], t.edges[i + 1]);
      if (!m) return false;
      const k = this.sim.g.link(l, m);
      if (!k.legal) return room > 110;
      if (m.turn !== 'straight' || (k.group && !t.edges[i].to.minor)) return true;
      l = k.dst!;
    }
    return true;
  }

  private load(to: Lane) {
    const a = this.a, s = (a.s / a.lane.len) * to.len, q = queueOf(to);
    for (let j = q.length - 1; j >= 0; j--) {
      const o = q[j];
      if (o === a || o.s < s) continue;
      return Math.min(80, o.s - s + o.v * 4);
    }
    return 80;
  }

  private pass(b: Body | null, o: Agent | null) {
    const a = this.a, sim = this.sim, l = a.lane, e = l.edge;
    if (e.internal || e.roundabout) return;
    l.path.at(a.s, P);
    const fx = P.dx, fz = P.dz, x0 = P.x, z0 = P.z;
    const src = (b ?? o)!;
    const v = b ? Math.max(0, b.vx * fx + b.vz * fz) : o!.v;
    const c = Math.abs(src.dx * fx + src.dz * fz), sn = Math.abs(src.dx * fz - src.dz * fx);
    const hw = sn * src.hl + c * src.hw, hl = c * src.hl + sn * src.hw;
    const fwd = (src.x - x0) * fx + (src.z - z0) * fz, lat = (src.z - z0) * fx - (src.x - x0) * fz;
    if (fwd < 0) return;
    const moving = v > 1.5;
    const v0 = this.cruise(e);
    if (moving && (v > v0 * 0.72 || fwd > 45)) return;
    if (o && !moving && o.held.length) return;
    const bike = o?.cls === BIKE;
    if (!moving && o && this.row(o, x0, z0, fx, fz, fwd + hl) > fwd + hl + 1) return;
    const stays = !moving && (b ? !b.ai || !!b.dwelling || !sim.clearance?.queued(b) || this.idle > 8 : o!.parked || !!o!.mood?.resting || o!.wait === 'held');
    if (o && !moving && !stays && !bike && (sim.helmOps.validQueue(a) || this.line(o) > 1)) return;
    const late = stays && this.idle > 3;
    const rel = Math.max(4, Math.min(v0, Math.max(a.v, 8) + 4) - v);
    const tail = moving ? fwd + hl : this.row(src, x0, z0, fx, fz, fwd + hl);
    const reach = tail + a.hl + (late ? 1 : 6), time = reach / rel, need = reach + v * time + (moving ? (bike ? 12 : 25) : late ? 0 : 10);
    const run = this.runway(250);
    if (run < need || this.left() < need + (late ? 6 : 15)) return;
    sim.life.ops.ahead(a, Math.min(need, 80), Q);
    if (Q.dx * fx + Q.dz * fz < (late || bike ? 0.94 : 0.97)) return;
    const K = this.o.planner.kerbs, outer = e.lanes[e.lanes.length - 1];
    const right = outer.lat + K.edge(outer, (a.s / l.len) * outer.len, 1) - l.lat;
    const far = e.rev && drivable(e.rev) ? e.rev.lanes[e.rev.lanes.length - 1] : null;
    const leftEdge = (far ? -(far.lat + K.edge(far, far.path.project(x0, z0).s, 1)) : e.lanes[0].lat - K.edge(e.lanes[0], (a.s / l.len) * e.lanes[0].len, -1)) - l.lat;
    const m = moving ? 0.8 : late ? 0.45 : 0.55;
    for (const s of [lat - hw - a.hw - m, lat + hw + a.hw + m]) {
      if (s - a.hw < leftEdge + 0.1 || s + a.hw > right - 0.1 || Math.abs(s) < 0.3) continue;
      if (s > lat && moving) continue;
      const oncoming = !e.oneway && l.lat + s < a.hw;
      if (!this.open(s, need + (oncoming && !late ? 20 : 0), time, src, oncoming)) continue;
      const body: Body = b ?? { x: o!.x, z: o!.z, vx: 0, vz: 0, hl: o!.hl, hw: o!.hw, dx: o!.dx, dz: o!.dz, kind: 'crash' };
      this.mark = { o, b: body, live: moving, since: sim.time, until: sim.time + time + 8 };
      a.passing = body;
      a.blink = s < 0 ? 'left' : 'right'; a.blinkUntil = sim.time + 2;
      const by = Math.abs(s - a.shift);
      this.sweep(s, clamp(fwd - hl - a.hl + 1, Math.max(4, by * 2), clamp(by * 7, 10, 28)));
      return;
    }
  }

  private row(skip: Agent | Body, x0: number, z0: number, fx: number, fz: number, end: number) {
    const a = this.a;
    const list: [number, number][] = [];
    const add = (x: number, z: number, hw: number, hl: number) => {
      const lon = (x - x0) * fx + (z - z0) * fz, lat = (z - z0) * fx - (x - x0) * fz;
      if (lon > 0 && lon < end + 60 && Math.abs(lat) < hw + a.hw + 0.2) list.push([lon - hl, lon + hl]);
    };
    this.sim.around(x0 + fx * end, z0 + fz * end, 60, (o) => { if (o !== a && o !== skip && !o.dead && o.v < 2) add(o.x, o.z, o.hw, o.hl); });
    for (const b of this.sim.life.ops.bodies(x0 + fx * end, z0 + fz * end, 60, this.near)) if (b !== skip && thing(b) && still(b)) add(b.x, b.z, b.hw, b.hl);
    list.sort((p, q) => p[0] - q[0]);
    for (const [s0, s1] of list) if (s1 > end && s0 < end + a.hl * 2 + 10) end = s1;
    return end;
  }

  private jump(bus: Body) {
    const a = this.a, sim = this.sim, l = a.lane, e = l.edge, K = this.o.planner.kerbs;
    if (e.internal || e.roundabout || a.glide || !e.rev || !drivable(e.rev) || l.index > 0) return false;
    l.path.at(a.s, P);
    const { x: x0, z: z0, dx: fx, dz: fz } = P;
    if (bus.dx * fx + bus.dz * fz < 0.9) return false;
    const fwd = (bus.x - x0) * fx + (bus.z - z0) * fz, lat = (bus.z - z0) * fx - (bus.x - x0) * fz;
    if (fwd < 0 || fwd > 50) return false;
    const run = this.runway(120), end = fwd + bus.hl + a.hl;
    if (end + 10 > run) {
      let d = l.len - a.s;
      for (const n of a.plan) { if (n.src && n.move!.turn !== 'straight') { if (n.move!.turn !== 'left') return false; break; } d += n.len; if (d > run + 5) break; }
    }
    sim.life.ops.ahead(a, Math.min(end, run), Q);
    if (Q.dx * fx + Q.dz * fz < 0.96) return false;
    const far = e.rev.lanes[e.rev.lanes.length - 1];
    const leftEdge = -(far.lat + K.edge(far, far.path.project(x0, z0).s, 1)) - l.lat;
    let inner = lat - bus.hw;
    for (let o = a.leader, i = 0; o && i < 6; o = o.leader, i++) inner = Math.min(inner, (o.z - z0) * fx - (o.x - x0) * fz - o.hw);
    const s = inner - a.hw - 0.5;
    if (s - a.hw < leftEdge - 0.1) return false;
    const need = Math.min(end + 8, Math.max(run, end));
    if (!this.open(s, need, need / 7, bus, true)) return false;
    const o = a.leader, gap = o ? Math.hypot(o.x - a.x, o.z - a.z) - o.hl - a.hl : fwd - bus.hl - a.hl;
    const mark = { o: null, b: bus, live: false, since: sim.time, until: sim.time + need / 5 + 8, jump: true };
    if (gap < 5) {
      if (!this.wriggle(s)) return false;
      this.after = { ...mark, to: s };
      return true;
    }
    this.mark = mark;
    a.passing = bus;
    a.blink = 'left'; a.blinkUntil = sim.time + 2;
    this.sweep(s, clamp(gap + 2, 6, 16));
    return true;
  }
  private after: (NonNullable<Pilot['mark']> & { to: number }) | null = null;

  private creep(b: Body) {
    const a = this.a, ops = this.sim.life.ops;
    let at = 0, low = Infinity;
    for (let d = 0; d < 20; d += 1) { ops.ahead(a, d, Q); const r = Math.hypot(b.x - Q.x, b.z - Q.z); if (r < low) { low = r; at = d; } }
    ops.ahead(a, at, Q);
    const lat = (b.z - Q.z) * Q.dx - (b.x - Q.x) * Q.dz, room = a.hw + b.hw + 0.8;
    for (const s of [lat - room, lat + room].sort((p, q) => Math.abs(p - a.shift) - Math.abs(q - a.shift))) {
      if (Math.abs(s) > 3.5) continue;
      let ok = true;
      for (let d = 2; d <= at + a.hl + 4 && ok; d += 2) {
        ops.ahead(a, d, Q);
        const x = Q.x - Q.dz * s, z = Q.z + Q.dx * s;
        this.sim.around(x, z, 8, (o) => { if (o !== a && !o.dead && touch(x, z, Q.dx, Q.dz, a.hw + 0.2, a.hl, o)) ok = false; });
        for (const o of ops.bodies(x, z, 10, this.near)) if (o !== b && o.ref !== this.ref && touch(x, z, Q.dx, Q.dz, a.hw + 0.3, a.hl + 0.2, o)) { ok = false; break; }
      }
      if (!ok) continue;
      this.mark = { o: null, b, live: false, since: this.sim.time, until: this.sim.time + 14, creep: true };
      a.passing = b;
      this.sweep(s, Math.max(3, at - a.hl));
      return;
    }
  }

  private line(o: Agent) {
    let n = 1;
    for (let q = o; n < 3 && q.leader && q.leader.v < 1.5 && Math.hypot(q.leader.x - q.x, q.leader.z - q.z) < 20; q = q.leader) n++;
    return n;
  }

  private open(s: number, need: number, time: number, skip: Agent | Body, oncoming: boolean) {
    const a = this.a, fx = P.dx, fz = P.dz, x0 = P.x, z0 = P.z;
    const hits = (x: number, z: number, dx: number, dz: number, hw: number, hl: number, v: number) => {
      const rx = x - x0, rz = z - z0, lon = rx * fx + rz * fz;
      if (lon < -40 || lon > need + 200) return false;
      const c = dx * fx + dz * fz, co = Math.abs(c), sn = Math.abs(dx * fz - dz * fx);
      if (Math.abs(rz * fx - rx * fz - s) > co * hw + sn * hl + a.hw + 0.25) return false;
      const el = co * hl + sn * hw;
      if (c < -0.5 && v > 0.5) return lon > -el - a.hl && lon < need + v * (time + 2.5) + (oncoming ? 25 : 10);
      if (lon < 0 && Math.abs(rz * fx - rx * fz) < 1.2 && c > 0.5) return false;
      if (lon < 0) return -lon < el + a.hl + 2 + Math.max(0, v - a.v) * 2;
      return lon - el < need + (v > 1 ? 5 : 0) - (v > a.v ? v * time * 0.5 : 0);
    };
    for (const o of this.sim.agents) if (o !== a && o !== skip && !o.dead && !(Math.abs(o.y - a.y) > 4) && hits(o.x, o.z, o.dx, o.dz, o.hw, o.hl, o.v)) return false;
    for (const b of this.sim.life.ops.bodies(x0 + fx * need * 0.5, z0 + fz * need * 0.5, need * 0.5 + 120, this.near)) {
      if (b === skip || Math.abs((b.y ?? a.y) - a.y) > 4) continue;
      if (hits(b.x, b.z, b.dx, b.dz, b.hw, b.hl, Math.hypot(b.vx, b.vz))) return false;
    }
    return true;
  }

  private passing(left: number) {
    const a = this.a, M = this.mark!, sim = this.sim;
    if (M.o) { const o = M.o; M.b.x = o.x; M.b.z = o.z; M.b.dx = o.dx; M.b.dz = o.dz; }
    const b = M.b, lon = (b.x - a.x) * a.dx + (b.z - a.z) * a.dz, reach = a.hl + b.hl;
    const q = queueOf(a.lane), beside = q.some((o) => o !== a && Math.abs(o.s - a.s) < o.hl + a.hl + 3);
    const done = () => {
      this.mark = null; a.passing = null; this.passed = sim.time;
      q.sort((p, r) => r.s - p.s);
      this.sweep(0, clamp(a.v * 1.6, 8, 26));
    };
    if (M.jump) {
      const l = a.lane, turning = (l.src && l.move!.turn !== 'straight') || (!l.src && l.len - a.s < 4 && !!a.plan[0]?.move && a.plan[0].move.turn !== 'straight');
      if (lon < -(reach + 3) || turning || sim.time > M.until || Math.min(this.idle, sim.time - M.since) > 5 || (lon > reach && this.oncoming(lon + reach))) done();
      return;
    }
    const stalled = Math.min(this.idle, sim.time - M.since) > 4;
    if (stalled && (beside || lon <= reach + 1)) { done(); return; }
    if (M.creep && lon < -(reach + 1)) { done(); return; }
    if ((M.o && M.o.dead) || lon < -(reach + 2)) {
      const next = q.find((o) => o !== a && o.s > a.s && o.s - a.s < 25 && o.v < a.v);
      if (!M.live && !M.creep) {
        a.lane.path.at(a.s, P);
        for (const n of sim.life.ops.bodies(a.x, a.z, 30, this.near)) {
          if (n === b || !thing(n) || !still(n)) continue;
          const d = (n.x - P.x) * P.dx + (n.z - P.z) * P.dz, w = (n.z - P.z) * P.dx - (n.x - P.x) * P.dz;
          if (d > -n.hl && d - n.hl < a.hl + 14 && Math.abs(w) < n.hw + a.hw + 0.3 && Math.abs(w - this.to) > n.hw + a.hw + 0.1) {
            this.mark = { o: null, b: n, live: false, since: sim.time, until: sim.time + 8 }; a.passing = n; return;
          }
        }
      }
      if (beside || (next && this.runway(60) > 40 && left > 60 && !M.live && next.v < 1 && (next.parked || next.mood?.resting || next.wait === 'held' || next.wait === 'blocked'))) {
        if (next && !beside) { this.mark = { o: next, b: { ...b, x: next.x, z: next.z, hl: next.hl, hw: next.hw }, live: false, since: sim.time, until: sim.time + 6 }; a.passing = this.mark.b; }
        return;
      }
      done(); return;
    }
    if (M.creep) { if (sim.time > M.until || Math.hypot(b.vx, b.vz) > 1.5) done(); return; }
    if (lon > reach + 1) {
      a.lane.path.at(a.s, P);
      const danger = !this.open(this.to, Math.max(15, lon + reach), 1.5, M.o ?? b, false) && this.oncoming(lon + reach);
      if (danger || sim.time > M.until || Math.min(this.idle, sim.time - M.since) > 5 || (M.live && this.runway(60) < 30) || (a.lane.src && a.lane.group && !a.lane.edge.from.minor)) done();
    }
  }

  private oncoming(within: number) {
    const a = this.a;
    let hit = false;
    this.sim.around(a.x + a.dx * 40, a.z + a.dz * 40, 60, (o) => {
      if (o === a || o.dx * a.dx + o.dz * a.dz > -0.5) return;
      const rx = o.x - a.x, rz = o.z - a.z, lon = rx * a.dx + rz * a.dz;
      if (lon > 0 && lon < within + o.v * 3 + 10 && Math.abs(rz * a.dx - rx * a.dz) < 3) hit = true;
    });
    return hit;
  }

  brief = false;

  jam(): Map<Edge, number> | null {
    const a = this.a, t = a.trip;
    if (!t || this.phase !== 'drive' || this.idle < 6) return null;
    this.brief = !!a.blocker?.ai;
    const out = new Map<Edge, number>();
    let d = -a.s;
    for (let i = Math.max(0, t.i); i < t.edges.length && d < 120; i++) { if (i > t.i) out.set(t.edges[i], 120); d += t.edges[i].center.len; }
    return out.size ? out : null;
  }


  private recheck(left: number) {
    const a = this.a, K = this.o.planner.kerbs, b = this.trip.berth, t = a.trip!;
    K.look(b.stop.x, b.stop.z, 70, this.ref);
    const out = !!this.trip.out;
    if (K.free(b.lane, b.s, b.stop.side, this.size, true, out) || this.tries > 4) return;
    const [s0, s1] = K.span(b.lane.edge), k = b.lane.len / b.lane.edge.lanes[0].len;
    const least = t.i === t.edges.length - 1 ? b.s - left + (a.v * a.v) / 8 + 3 : s0 * k;
    const lo = Math.max(s0 * k, least), hi = Math.max(s1 * k, b.s);
    const find = (o: boolean) => (K.afoot() && lo < b.s ? K.nearest(b.lane, b.s, b.stop.side, this.size, lo, b.s, true, 40, o) : null) ?? K.nearest(b.lane, b.s, b.stop.side, this.size, lo, hi, true, 50, o);
    const n = out ? find(true) ?? (K.free(b.lane, b.s, b.stop.side, this.size, true) ? null : find(false)) : find(false);
    this.tries++;
    if (!n) return;
    this.moveBerth(n);
  }

  private moveBerth(n: Berth) {
    const t = this.a.trip!;
    this.release();
    this.trip = { ...this.trip, berth: n, plan: { ...this.trip.plan, stop: n.stop } };
    this.shown = { ...this.shown, stop: n.stop };
    this.release = this.o.hold(n);
    t.goal = { lane: n.lane, s: n.s, dist: 0 };
    this.measure();
    this.best = Infinity;
  }

  private settleHere() {
    const a = this.a, K = this.o.planner.kerbs, b = this.trip.berth, l = a.lane;
    if (this.docking || l.src || l.edge.internal || a.glide) return false;
    const side = l.edge === b.lane.edge ? b.stop.side : 1, k = K.laneFor(l.edge, side);
    if (k !== l) return false;
    K.look(a.x, a.z, 30, this.ref);
    const room = Math.min(8, a.scanGap - 1.5, a.leader ? Math.hypot(a.leader.x - a.x, a.leader.z - a.z) - a.hl - a.leader.hl - 1.5 : 8, l.len - a.s - 0.5);
    for (let d = room; d >= 4; d -= 1) if (K.free(l, a.s + d, side, this.size, false)) {
      this.moveBerth(K.berth(l, a.s + d, side, this.size));
      const t = a.trip!;
      if (t.i < t.edges.length - 1) { t.edges = t.edges.slice(0, t.i + 1); a.plan = []; this.trip = { ...this.trip, edges: t.edges, marks: this.trip.marks.slice(0, t.i + 1) }; this.measure(); }
      this.dock(d); this.idle = 0;
      return false;
    }
    return Math.abs(a.shift - K.offset(K.edge(l, a.s, side), this.size, side)) < 0.6;
  }
}

export function seat(sim: Sim, a: Agent, x: number, z: number, yaw: number) {
  a.ox = a.oz = a.oyaw = a.shift = a.shiftGoal = a.shiftV = 0;
  sim.life.ops.glide(a, 0, 1);
  sim.pose(a, 0);
  const rx = x - a.x, rz = z - a.z, lat = rz * a.dx - rx * a.dz, lon = rx * a.dx + rz * a.dz;
  a.shift = a.shiftGoal = Math.abs(lat) > 0.02 ? lat : 0;
  if (Math.abs(lon) > 0.05) { a.ox = a.dx * lon; a.oz = a.dz * lon; }
  sim.pose(a, 0);
  const d = wrap(yaw - a.yawBody);
  if (Math.abs(d) > 1e-3) { a.oyaw = d; sim.pose(a, 0); }
}
