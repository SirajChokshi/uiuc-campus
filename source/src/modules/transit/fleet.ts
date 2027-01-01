import type { TransitRoute, TransitStop } from '../../core/data.ts';
import { yawForward, yawFromDir } from '../../core/geo.ts';
import type { Ctx, Quality } from '../../core/types.ts';
import type { Course } from '../traffic/api.ts';
import { Glance, nextJunction } from './thrift.ts';
import type { SpawnOpts, Vehicle } from '../vehicles/api.ts';
import type { Bus } from './api.ts';
import { ridersBusKept, ridersOpenBus, ridersOpenBuses, ridersWatchBuses } from './peaceful-borrow/borrow.ts';
import { rect, touches, type Blob } from './clutter.ts';
import { timeAt, type Pattern, type Stop } from './network.ts';
import { ACCEL, DECEL, pose, type Junction } from './path.ts';
import { boardable, driven, type Sim, type Trip } from './sim.ts';
import { sentAway } from './ntransit/yield.ts';
import { continueRun, goesOn, pullUp } from './terminus.ts';
import { settleDown, shake, shaken, steady } from './ntransit/shaken.ts';
import { pulledUp } from './drive-stuck/pulledup.ts';
import type { Avoid } from './drive-hooks/avoid.ts';

const LIMITS: Record<Quality, { radius: number; max: number }> = {
  low: { radius: 220, max: 6 }, medium: { radius: 280, max: 9 }, high: { radius: 340, max: 12 }, ultra: { radius: 420, max: 16 },
};
const STANDARD = 12.4;
const RELEASE = 1.4;
const MAKE_ROOM = 15, REST = 20;
const ease = (t: number) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };

export function stopSpeed(d: number, decel = DECEL) {
  if (d <= 0) return 0;
  const k = 0.75, d0 = decel / (k * k);
  return d < d0 ? k * d : Math.sqrt(2 * decel * (d - d0 / 2));
}

interface Swing { from: number; hold: number; amt: number; lead: number; tail: number }
const swingAt = (w: Swing, rel: number) => w.amt * (rel < 0 ? ease(1 + rel / w.lead) : ease(1 - Math.max(0, rel - w.hold) / w.tail));
const tmp = pose(), tmp2 = pose();

export class LiveBus implements Bus {
  trip: Trip;
  vehicle: Vehicle;
  v = 0;
  dwell = 0;
  held = 0;
  serve = false;
  decided = -1;
  blocked = 0;
  blocker: LiveBus | Vehicle | 'person' | null = null;
  yielded: LiveBus | null = null;
  lead = 0;
  waited = 0;
  passed: Junction | null = null;
  x = 0; y = 0; z = 0; dx = 0; dz = -1;
  pinned = false;
  called?: number;
  done = false;
  pull = 0;
  swing: Swing | null = null;
  acc = 0;
  pedWait = 0;
  release = 0;
  hold: '' | 'light' | 'stop' | 'traffic' = '';
  signal: 'light' | 'stop' = 'light';
  course: Course | null = null;
  shared = false;
  glance = new Glance<NonNullable<LiveBus['blocker']>>();
  avoid: Avoid | null = null;

  half = 0;
  back = 0;
  front = 0;
  rear = 0;
  tail = 0;

  constructor(trip: Trip, vehicle: Vehicle) {
    this.trip = trip; this.vehicle = vehicle;
    const len = vehicle.size.z || STANDARD;
    this.half = len / 2;
    this.back = Math.max(0, (len - STANDARD) / 2);
    if (vehicle.articulated) { this.front = len * 0.38 - this.back; this.rear = this.back - len * 0.067; }
    else { this.front = len * 0.3 - this.back; this.rear = len * 0.275 + this.back; }
    this.tail = vehicle.articulated ? this.rear + 9 : this.rear;
  }
  get pattern() { return this.trip.pattern; }
  get route(): TransitRoute { return this.pattern.route; }
  get headsign() { return this.pattern.headsign; }
  get nextStop(): TransitStop | null { return this.pattern.calls[this.trip.i]?.stop.data ?? null; }
  get atStop(): TransitStop | null { return this.trip.dwelling ? this.nextStop : null; }
  get stop(): Stop | null { return this.pattern.calls[this.trip.i]?.stop ?? null; }
  get upcoming() { return this.ahead().map((i) => this.pattern.calls[i].stop.data); }
  get terminal() { return !boardable(this.pattern, this.trip.i); }

  ahead(): number[] {
    const n = this.pattern.calls.length, from = this.trip.i + (this.trip.dwelling ? 1 : 0), out: number[] = [];
    if (this.pattern.path.loop) for (let k = 0; k < n - (this.trip.dwelling ? 1 : 0); k++) out.push((from + k) % n);
    else for (let i = from; i < n; i++) out.push(i);
    const A = this.avoid;
    return A ? out.filter((i) => !A.skips(this.pattern, i)) : out;
  }

  toCall(i: number) {
    const d = this.pattern.calls[i].s - this.trip.s;
    return this.pattern.path.loop && d < -1 ? d + this.pattern.path.length : d;
  }
}

type Spot = Pick<Trip, 'pattern' | 's' | 'long' | 'way'>;

export interface RiderHooks {
  ridden(): LiveBus | null;
  wanted(b: LiveBus, i: number): boolean;
  arrived(b: LiveBus): void;
  departing(b: LiveBus): void;
  finished(b: LiveBus): void;
  stuck?(b: LiveBus): void;
}

export class Fleet {
  buses: LiveBus[] = [];
  avoid: Avoid | null = null;
  private ctx: Ctx;
  private sim: Sim;
  private hooks: RiderHooks;
  private rng: () => number;
  private radius: number;
  private max: number;
  private scan = 0;
  private fill = true;
  private byVehicle = new Map<Vehicle, LiveBus>();

  constructor(ctx: Ctx, sim: Sim, hooks: RiderHooks) {
    this.ctx = ctx; this.sim = sim; this.hooks = hooks;
    this.rng = ctx.rng('transit.fleet');
    const l = LIMITS[ctx.config.quality] ?? LIMITS.high;
    this.radius = l.radius; this.max = l.max;
    ctx.events.on?.('vehicle:crash', (e) => {
      for (const [me, by] of [[e.vehicle, e.other], [e.other, e.vehicle]]) { const b = me && this.byVehicle.get(me); if (b) shake(b, e.force, by, b === hooks.ridden()); }
    });
  }

  refill() { this.fill = true; this.scan = 0; this.carried.clear(); this.rest = 0; }

  private carried = new Map<LiveBus, number>();
  private rest = 0;

  private makeRoom(x: number, z: number, ridden: LiveBus | null) {
    for (const [b, until] of this.carried) if (until < this.sim.now || !this.buses.includes(b)) this.carried.delete(b);
    if (!this.carried.size) return false;
    let far: LiveBus | null = null, most = 120;
    for (const b of this.buses) {
      const d = Math.hypot(b.x - x, b.z - z);
      if (d > most && b !== ridden && !b.pinned && !b.trip.way && !this.seen(b.x, b.z, b.half)) { far = b; most = d; }
    }
    if (!far) return true;
    far.trip.holdUntil = this.sim.now + 40;
    this.carried.delete(this.carried.keys().next().value!);
    this.drop(far);
    this.rest = this.sim.now + REST;
    return true;
  }

  update(dt: number) {
    ridersWatchBuses(this.byVehicle);
    ridersOpenBuses(this.ctx);
    this.scan -= dt;
    if (this.scan <= 0) { this.scan = 0.5; this.stream(); }
    for (const b of [...this.buses]) {
      if (!this.ctx.services.vehicles.all.includes(b.vehicle) || b.vehicle.driver === 'player' || ridersBusKept(b.vehicle)) { this.drop(b, false); continue; }
      if (b.vehicle.kinematic === false) b.vehicle.setKinematic(true);
      this.drive(b, dt);
      if (b.done) this.drop(b);
    }
  }

  private stream() {
    const p = this.ctx.services.player.position, ridden = this.hooks.ridden();
    for (const b of [...this.buses]) {
      if (b === ridden) continue;
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (d > this.radius + 60 && !(b.pinned && d < this.radius + 400)) this.drop(b);
      else if (b.trip.leaving && !this.seen(b.x, b.z, b.half)) this.drop(b);
      else if (b.blocked > 10 && !this.seen(b.x, b.z, b.half) && this.jammed(b)) { b.trip.holdUntil = this.sim.now + 40; this.drop(b); }
    }
    if (this.makeRoom(p.x, p.z, ridden) || this.sim.now < this.rest) return;
    if (this.buses.length >= this.max) { this.fill = false; return; }
    const cands: { tr: Trip; d: number }[] = [];
    for (const tr of this.sim.trips) {
      if (tr.live || tr.holdUntil > this.sim.now || !this.sim.running(tr)) continue;
      if (!tr.pattern.path.loop && tr.pattern.duration - tr.t < 12) continue;
      tr.pattern.path.at(tr.s, tmp);
      const d = Math.hypot(tmp.x - p.x, tmp.z - p.z);
      if (d > this.radius) continue;
      if (!this.fill && d < this.radius * 0.7 && (d < 90 || this.visible(tmp.x, tmp.z))) continue;
      cands.push({ tr, d });
    }
    cands.sort((a, b) => a.d - b.d);
    let made = 0;
    for (const { tr } of cands) {
      if (this.buses.length >= this.max || (!this.fill && made >= 1)) break;
      tr.pattern.path.at(tr.s, tmp);
      if (this.buses.some((b) => Math.hypot(b.x - tmp.x, b.z - tmp.z) < 70)) continue;
      if (this.spawn(tr)) made++;
    }
    this.fill = false;
  }

  visible(x: number, z: number) {
    const c = this.ctx.camera, e = c.matrixWorld.elements;
    const dx = x - c.position.x, dz = z - c.position.z, d = Math.hypot(dx, dz) || 1, f = Math.hypot(e[8], e[10]) || 1;
    return (-e[8] * dx - e[10] * dz) / (d * f) > 0.35;
  }

  clear(x: number, z: number, r: number, self?: Vehicle) {
    return !this.ctx.services.vehicles.near(x, z, r).some((v) => v !== self);
  }

  private bent(tr: Spot) { return tr.long && Math.abs(tr.pattern.path.turn(tr.s - 14, tr.s + 6)) > 0.3; }

  private room(tr: Spot) {
    const path = tr.pattern.path;
    path.at(tr.s - (tr.long ? 3 : 0), tmp2);
    return this.clear(tmp2.x, tmp2.z, tr.long ? 19 : 16);
  }

  spawn(tr: Trip, force = false): LiveBus | null {
    if (tr.live) return this.buses.find((b) => b.trip === tr) ?? null;
    const q = tr.pattern.path.body(tr.s, 3.75, pose(), 0, 0, 3.4);
    if (!force && (this.bent(tr) || !this.room(tr))) return null;
    if (this.avoid?.bars(tr.pattern.path, tr.s, tr.long)) return null;
    const r = tr.pattern.route;
    const opts: SpawnOpts = { owner: 'transit', kinematic: true, driver: 'ai', enterable: false, y: this.ground(tr, q.x, q.z, tr.s), label: `${r.shortName} ${tr.pattern.headsign}`, body: tr.long && !this.bent(tr) ? 'articulated' : 'standard' };
    const v = this.ctx.services.vehicles.spawn('bus', q.x, q.z, yawFromDir(q.dx, q.dz), opts);
    if (!v) return null;
    v.owner = 'transit'; v.driver = 'ai';
    v.setKinematic(true);
    const b = new LiveBus(tr, v);
    b.avoid = this.avoid;
    tr.live = true;
    if (tr.pattern.path.loop && tr.i >= tr.pattern.calls.length) tr.i = 0;
    if (tr.dwelling) { this.park(b, tr.pattern.calls[tr.i].pull); b.dwell = Math.max(2, tr.pattern.calls[tr.i].depart - tr.t); b.serve = true; b.decided = tr.i; }
    else {
      b.v = tr.pattern.path.limit(tr.s) * (tr.s < 5 ? 0 : 0.8);
      if (tr.pattern.calls[tr.i] && this.hooks.wanted(b, tr.i)) b.v = Math.min(b.v, stopSpeed(Math.max(0, b.toCall(tr.i) - 3), 1.6));
    }
    this.buses.push(b); this.byVehicle.set(v, b);
    ridersWatchBuses(this.byVehicle);
    ridersOpenBus(v);
    this.place(b);
    return b;
  }

  drop(b: LiveBus, remove = true) {
    const i = this.buses.indexOf(b);
    if (i < 0) return;
    this.buses.splice(i, 1); this.byVehicle.delete(b.vehicle);
    if (remove && !ridersBusKept(b.vehicle)) this.ctx.services.vehicles.remove(b.vehicle);
    this.release(b.trip);
  }

  release(tr: Trip) {
    tr.live = false; tr.way = undefined;
    if (tr.extra) { this.sim.removeExtra(tr); return; }
    if (Math.abs(tr.delay) > tr.pattern.headway * 0.5) tr.delay = 0;
    this.sim.advance(tr, 0);
  }

  evict(x: number, z: number, r: number, keep?: LiveBus) {
    this.ctx.services.traffic?.clear?.(x, z, r);
    for (const b of [...this.buses]) if (b !== keep && Math.hypot(b.x - x, b.z - z) < r) { b.trip.holdUntil = this.sim.now + 20; this.drop(b); }
  }

  private ground(tr: Spot, x: number, z: number, s: number) {
    const base = this.ctx.geo.height(x, z), y = this.ctx.services.world.groundY(x, z, driven(tr).onDeck(s) ? undefined : base);
    return Number.isFinite(y) ? y : base;
  }

  private indicator(b: LiveBus): Vehicle['indicator'] {
    if (shaken(b)) return 'hazard';
    const tr = b.trip, path = driven(tr);
    if (tr.dwelling) return b.dwell < 2 && !b.terminal ? 'left' : 'hazard';
    const gl = b.glance;
    if (gl.bendTrip !== tr || !(Math.abs(tr.s - gl.bendS) < 1)) { gl.bend = path.turn(tr.s + 2, tr.s + 32); gl.bendS = tr.s; gl.bendTrip = tr; }
    const turn = gl.bend;
    if (Math.abs(turn) > 0.6) return turn > 0 ? 'right' : 'left';
    if (tr.pattern.calls[tr.i] && b.serve && b.toCall(tr.i) < 40) return 'right';
    return b.pull > 0.3 || b.release > 0 ? 'left' : null;
  }

  park(b: LiveBus, amt: number) {
    b.pull = amt;
    b.swing = amt > 0 ? { from: b.trip.s - b.tail, hold: b.tail + b.front, amt, lead: 20, tail: Math.max(18, amt * 13) } : null;
    b.acc = 0; b.release = 0; b.hold = ''; settleDown(b);
    b.passed = null; b.waited = 0; b.blocked = 0; b.lead = 0; b.yielded = null;
  }

  private rel(b: LiveBus, s: number, from: number) {
    const path = b.pattern.path, d = s - from;
    return path.loop ? d - Math.round(d / path.length) * path.length : d;
  }

  private offset(b: LiveBus, s: number) { return b.swing ? swingAt(b.swing, this.rel(b, s, b.swing.from)) : 0; }

  private aim(b: LiveBus, toStop: number) {
    const F = b.front, T = b.tail, s = b.trip.s, amt = b.pattern.calls[b.trip.i].pull, end = s + toStop - T, lead = Math.max(20, amt * 12);
    if (amt <= 0 || toStop > lead + T + F + 4) return;
    const w = b.swing;
    if (w && this.rel(b, s, w.from) < w.hold + w.tail + T + 1) return;
    const room = Math.min(lead, toStop - T - F), k = Math.min(1, room / (lead * 0.8));
    if (k > 0.35) b.swing = { from: end, hold: T + F, amt: amt * k, lead: room, tail: Math.max(18, amt * k * 13) };
  }

  place(b: LiveBus, dt = 0) {
    const path = driven(b.trip), s = b.trip.s, F = b.front, R = b.rear, T = b.tail;
    b.pull = this.offset(b, s - b.back);
    if (b.swing && this.rel(b, s, b.swing.from) > b.swing.hold + b.swing.tail + T + 1) b.swing = null;
    const q = path.body(s, F, tmp, this.offset(b, s + F), this.offset(b, s - R), R);
    b.x = q.x - q.dx * b.back; b.z = q.z - q.dz * b.back; b.dx = q.dx; b.dz = q.dz;
    const gl = b.glance;
    gl.yT -= dt;
    if (dt <= 0 || gl.yTrip !== b.trip || !(Math.abs(s - gl.yS) < (this.hooks.ridden() === b ? 0 : b.shared ? 0.4 : 2.5)) || gl.yT < 0) {
      gl.yF = this.ground(b.trip, q.x + q.dx * F, q.z + q.dz * F, s + F); gl.yR = this.ground(b.trip, q.x - q.dx * R, q.z - q.dz * R, s - R);
      gl.yS = s; gl.yTrip = b.trip; gl.yT = 0.5;
    }
    const yf = gl.yF, yr = gl.yR;
    const y = yf + ((yr - yf) * (F + b.back)) / (F + R);
    b.y = dt > 0 && Math.abs(y - b.y) < 0.6 ? b.y + (y - b.y) * (1 - Math.exp(-dt * 14)) : y;
    b.vehicle.indicator = this.indicator(b);
    b.vehicle.place(b.x, b.y, b.z, yawFromDir(q.dx, q.dz), b.v);
  }

  private bodyAt(b: LiveBus, s: number, out: { x: number; z: number; dx: number; dz: number }) {
    const q = b.pattern.path.body(s, b.front, tmp2, this.offset(b, s + b.front), this.offset(b, s - b.rear), b.rear);
    out.x = q.x - q.dx * b.back; out.z = q.z - q.dz * b.back; out.dx = q.dx; out.dz = q.dz;
  }

  arrive(b: LiveBus, dwell: number) {
    const tr = b.trip, c = tr.pattern.calls[tr.i];
    b.v = 0; b.acc = 0; b.release = 0; b.hold = ''; tr.dwelling = true; b.dwell = dwell; b.held = 0; b.blocked = 0;
    this.sim.sync(tr, c.arrive, 0);
    this.place(b);
    this.hooks.arrived(b);
    this.ctx.events.emit('transit:arrive', { bus: b, stop: c.stop.data });
  }

  private nextCall(b: LiveBus) {
    const tr = b.trip;
    if (b.called === tr.i) b.called = undefined;
    tr.i++;
    if (tr.pattern.path.loop && tr.i >= tr.pattern.calls.length) tr.i = 0;
    b.decided = -1; b.serve = false;
  }

  private drive(b: LiveBus, dt: number) {
    const tr = b.trip, p = tr.pattern, path = driven(tr), ridden = this.hooks.ridden() === b;
    if (tr.dwelling) {
      const c = p.calls[tr.i];
      b.dwell -= dt; b.held += dt;
      if (this.avoid) this.avoid.leave(b);
      b.vehicle.indicator = this.indicator(b);
      this.sim.sync(tr, Math.min(c.depart - 0.01, Math.max(tr.t, c.arrive) + dt), dt);
      if (b.dwell > 0) return;
      this.hooks.departing(b);
      if (b.dwell > 0 || b.trip !== tr) return;
      if (!ridden && b.terminal && !p.exits && this.carryOn(b)) return;
      tr.dwelling = false;
      this.ctx.events.emit('transit:depart', { bus: b, stop: c.stop.data });
      this.nextCall(b);
      b.release = RELEASE;
      b.vehicle.indicator = this.indicator(b);
      return;
    }
    if (dt <= 0) return;
    if (b.release > 0) { b.release -= dt; return; }

    const shut = this.avoid ? this.avoid.gap(b, dt, ridden) : Infinity;
    if (b.done) return;
    const pace = ridden ? 1 : tr.delay > 15 ? 1.1 : tr.delay < -15 ? 0.88 : 1;
    let target = (b.back ? Math.min(path.limit(tr.s), path.limit(tr.s - 2 * b.back)) : path.limit(tr.s)) * pace;
    let rest = Infinity, restV = 0, brake = DECEL, hard = Infinity;
    const halt = (d: number, decel: number, v0 = 0) => {
      d = Math.max(0, d);
      if (rest === Infinity || v0 * v0 + stopSpeed(d, decel) ** 2 < restV * restV + stopSpeed(rest, brake) ** 2) { rest = d; restV = v0; brake = decel; }
    };

    const call = p.calls[tr.i];
    let toStop = Infinity;
    if (call) {
      toStop = b.toCall(tr.i) - (!ridden && tr.i === p.calls.length - 1 ? pullUp(p) : 0);
      if (b.decided !== tr.i) {
        b.decided = tr.i;
        const busy = Math.min(0.6, 0.2 + call.stop.calls.length * 0.06);
        b.serve = b.terminal || tr.i === 0 && !path.loop || this.rng() < (ridden ? (call.stop.data.shelter ? 0.4 : 0.12) : busy);
        if (b.called !== undefined && !ridden) b.serve = tr.i === b.called || b.terminal;
        else if (!ridden && !b.terminal && sentAway(b, tr.i)) b.serve = false;
      }
      if (!b.serve && toStop > (b.v * b.v) / 7 && (b.called === tr.i || this.hooks.wanted(b, tr.i))) b.serve = true;
      if (this.avoid?.skips(p, tr.i)) b.serve = false;
      if (b.serve) {
        halt(toStop, Math.min(3.5, Math.max(1.6, (b.v * b.v) / (2 * Math.max(toStop, 1)) - 0.3)));
        hard = toStop;
        this.aim(b, toStop);
      }
    } else if (!path.loop) {
      const left = path.length - tr.s;
      if (!p.exits && !ridden && goesOn(p) && this.seen(b.x, b.z, b.half) && this.carryOn(b, true)) return;
      if (left <= 0.5 || (ridden && !p.exits && left < 2.5 && b.v < 0.05)) { this.finish(b); return; }
      if (!p.exits) { if (ridden) halt(left, DECEL); else target = Math.min(target, Math.max(1, Math.sqrt(2 * DECEL * left))); }
    }

    const half = b.half - b.back;
    const sig = this.signalGap(b, half, dt);
    if (b.called === tr.i && b.serve && !ridden && b.v < 0.3 && sig < 1.5 && toStop < 14) { this.arrive(b, this.dwellFor(b)); return; }
    if (shut < Infinity) { halt(shut, this.avoid!.brake(b, shut)); hard = Math.min(hard, shut); }
    if (sig < Infinity) { halt(sig, Math.min(3, Math.max(DECEL, (b.v * b.v) / (2 * Math.max(sig, 1)) - 0.2))); hard = Math.min(hard, sig); }

    if (b.yielded && (b.lead -= dt) <= 0) b.yielded = null;
    const gl = b.glance;
    const pp = this.ctx.services.player.position;
    let ob = Math.abs(pp.x - b.x) + Math.abs(pp.z - b.z) < 60 ? null : gl.again(tr, tr.s, dt);
    if (ob) b.blocker = gl.blocker;
    else { ob = this.obstacle(b, half); gl.keep(ob, b.blocker, tr, tr.s, ridden || (!!b.blocker && b.blocker !== 'person' && !(b.blocker instanceof LiveBus) && b.blocker.driver === 'player'), b.shared, b.v, tr.id); }
    const first = b.blocker ? null : this.buses.find((o) => o.yielded === b);
    if (first) { ob.gap = 0; ob.v = 0; b.blocker = first; }
    const course = (b.course ??= { limit: Infinity, ahead: (d, out) => this.bodyAt(b, b.trip.s + d, out) });
    course.limit = ob.v < 2 ? Math.min(rest, ob.gap) : rest;
    course.queue = ob.v < 0.5 && ob.gap < rest ? ob.gap : Infinity;
    const jn = nextJunction(path.junctions, gl, tr, tr.s - b.half - b.back);
    course.line = !jn || jn.s - tr.s - half - jn.back > 60 ? Infinity : Math.max(-1, jn.s - tr.s - half - jn.back);
    const room = this.ctx.services.traffic?.share?.(b.vehicle, course) ?? null;
    b.shared = !!room;
    if (room) {
      if (room.cap < target) target = Math.max(room.cap, 2.5);
      if (room.cap < b.v - 0.3) { const dec = Math.min(8, 3 + (b.v - room.cap) * 3); b.v = Math.max(room.cap, b.v - dec * dt); b.acc = Math.min(b.acc, -dec * 0.5); }
      hard = Math.min(hard, room.wall);
      if (room.gap < Infinity) {
        const stand = room.stand ?? 2.5, at = Math.max(0, room.gap - stand);
        if (room.speed < 0.5 && !room.yielding) halt(at, Math.min(6, Math.max(2.2, (b.v * b.v) / (2 * Math.max(room.gap, 0.5)))), 0);
        if (at < ob.gap) {
          ob.gap = at; ob.v = room.speed;
          if (room.by === 'person' || (!room.by && !b.blocker)) b.blocker = 'person'; else if (room.by) b.blocker = this.byVehicle.get(room.by) ?? room.by;
        }
      }
    }
    if (ob.gap < Infinity) {
      halt(ob.gap - Math.min(6, ob.v * 0.6), 2.2, ob.v);
      hard = Math.min(hard, ob.gap + 1.5);
      if (b.serve && toStop < 32 + 2 * b.back && b.v < 0.5 && b.blocked > 1.5 && b.blocker !== 'person') { this.arrive(b, this.dwellFor(b)); return; }
    }
    b.blocked = ob.gap < 6 && b.v < 0.5 ? b.blocked + dt : 0;
    if (b.shared) b.pedWait = 0;
    if (b.pedWait >= 15) { b.pedWait += dt; if (b.pedWait > 22) b.pedWait = 0; }
    else b.pedWait = ob.ped && b.v < 0.5 ? b.pedWait + dt : 0;
    if (b.blocked > 5 && Math.floor(b.blocked) !== Math.floor(b.blocked - dt)) this.untangle(b, ridden);
    b.hold = b.v > 1 ? '' : ob.gap < 6 && ob.gap <= sig ? 'traffic' : sig < 4 ? b.signal : '';

    let cruise = target;
    if (b.swing && this.offset(b, tr.s + 6) > 0.1) cruise = Math.min(cruise, 9);
    if (room?.hasten && !ridden && b.v < 4 && rest > 3 && b.acc < 0.6 && cruise > b.v + 1) b.acc = Math.min(0.6, b.acc + 12 * dt);
    const before = b.v;
    this.pedals(b, dt, cruise, Math.min(cruise, path.limit(tr.s + 4) * pace), rest, restV, brake);
    steady(b, dt, before);
    let step = Math.min(b.v * dt, Math.max(0, hard));
    if (step < b.v * dt && hard > 0.5) { b.v = step / dt; b.acc = 0; }
    if (!Number.isFinite(step)) step = 0;

    tr.s += step;
    if (path.loop && tr.s >= path.length) tr.s -= path.length;
    if (call && (b.serve ? pulledUp(toStop - step, before, b.v) : toStop - step <= 0.25)) {
      if (b.serve) { this.arrive(b, this.dwellFor(b)); return; }
      this.nextCall(b);
    }
    let t = timeAt(p, tr.s, tr.i);
    if (path.loop && tr.i === 0 && tr.s > p.calls[0].s) t = timeAt(p, tr.s, p.calls.length);
    if (t < tr.t - p.cycle / 2) tr.t -= p.cycle;
    this.sim.sync(tr, t, dt);
    this.place(b, dt);
  }

  private dwellFor(b: LiveBus) {
    if (this.hooks.ridden() === b) return 4;
    if (this.hooks.wanted(b, b.trip.i)) return 10;
    return b.terminal ? 6 : 4 + this.rng() * 4;
  }

  canAppear(pattern: Pattern, s: number, long: boolean) { const tr = { pattern, s, long }; return !this.bent(tr) && this.room(tr) && !this.avoid?.bars(pattern.path, s, long); }

  seen(x: number, z: number, half: number) {
    const c = this.ctx.camera, e = c.matrixWorld.elements, dx = x - c.position.x, dz = z - c.position.z, d = Math.hypot(dx, dz), f = Math.hypot(e[8], e[10]) || 1;
    return d < 250 && (d < half + 15 || (-e[8] * dx - e[10] * dz) / (d * f) > 0.25);
  }

  private jammed(b: LiveBus) {
    let o = b.blocker;
    for (let k = 0; o instanceof LiveBus && k < 8; k++) {
      if (o === b) return true;
      if (o.trip.dwelling || o.hold === 'light' || o.v > 0.5) return false;
      o = o.blocker;
    }
    if (o instanceof LiveBus) return true;
    if (!o || o === 'person' || o.driver === 'player') return false;
    const why = this.ctx.services.traffic?.info?.(o)?.waiting;
    if (why === 'red') return b.blocked > 80;
    return why === 'blocked' || why === 'yield' || why === 'held' || b.blocked > (why ? 40 : 15);
  }

  private hulls(b: LiveBus, s: number, grow = 0): Blob[] {
    const path = driven(b.trip), w = 1.25 + grow, nose = s + b.half - b.back, n = b.vehicle.articulated ? 2 : 1, l = b.half / n;
    return Array.from({ length: n }, (_, k) => {
      const m = path.wrap(nose - l * (2 * k + 1)), q = path.body(m, l * 0.7, tmp2), o = this.offset(b, m);
      return rect(q.x - q.dz * o, q.z + q.dx * o, q.dx, q.dz, l, w);
    });
  }

  private passes(a: LiveBus, b: LiveBus) {
    const still = this.hulls(b, b.trip.s);
    for (let k = 2; k <= 30; k += 2) for (const h of this.hulls(a, a.trip.s + k, 0.1)) if (still.some((o) => touches(h, o))) return false;
    return true;
  }

  private untangle(b: LiveBus, ridden: boolean) {
    const o = b.blocker;
    if (!o || o === 'person' || !this.jammed(b)) return;
    if (o instanceof LiveBus) {
      if (o.blocker === b && !b.yielded && b.trip.id < o.trip.id) {
        const first = this.passes(b, o) ? b : this.passes(o, b) ? o : null;
        if (first) { first.yielded = first === b ? o : b; first.lead = 12; return; }
      }
      if (!this.seen(o.x, o.z, o.half) && o !== this.hooks.ridden() && b.blocked > 8) { o.trip.holdUntil = this.sim.now + 40; this.drop(o); return; }
      if (ridden && b.blocked > 12) this.hooks.stuck?.(b);
      return;
    }
    const T = this.ctx.services.traffic, managed = !!T?.info?.(o);
    if (managed && T!.clear && b.blocked > 12 && !this.seen(o.position.x, o.position.z, o.size.z / 2)) { T!.clear(o.position.x, o.position.z, 1); return; }
    if (ridden && b.blocked > (managed ? 30 : 25)) this.hooks.stuck?.(b);
  }

  private pedals(b: LiveBus, dt: number, cruise: number, soon: number, rest: number, restV: number, brake: number) {
    const v = b.v, jerk0 = 1.7;
    if (rest < 2.4 && restV < 0.3 && v < 2.4 && (v > 0.02 || rest < 2)) {
      const a = Math.min(2.5, Math.max(0.35, (v * v) / (2 * Math.max(rest - 0.3, 0.15))));
      b.acc = Math.min(-0.2, b.acc + Math.max(-4 * dt, Math.min(4 * dt, -a - b.acc)));
      b.v = Math.max(0, v + b.acc * dt);
      if (!b.v) b.acc = 0;
      return;
    }
    if (rest < 2.5 && v > restV && (v * v - restV * restV) / (2 * Math.max(rest, 0.05)) > 2.5) { b.acc = -Math.min(8, (v * v - restV * restV) / (2 * Math.max(rest, 0.05))); b.v = Math.max(0, v + b.acc * dt); return; }
    const stop = rest < Infinity ? stopSpeed(rest, brake) : Infinity, limit = Math.hypot(restV, stop);
    const goal = Math.min(cruise, limit), e = goal - v;
    let want: number, jerk = jerk0;
    if (limit < cruise && e < 2.2) {
      const slope = rest > 0.01 ? -((v - restV) * (stopSpeed(rest + 0.1, brake) - stop) * 10 * stop) / Math.max(limit, 0.5) : restV > 0.3 ? 0 : -2;
      const need = v > restV ? -(v * v - restV * restV) / (2 * Math.max(rest, 0.1)) : 0;
      want = Math.min(0.6, slope + e * 1.4);
      if (need < -brake * 1.25) want = Math.min(want, need);
      want = Math.max(want, rest < 12 ? -7 : -4.5);
      jerk = want < -3.2 ? 10 : want < b.acc - 1.5 ? 5 : 3;
    } else if (e > 0) want = Math.min(ACCEL * ((b.back ? 1.1 : 1.2) - 0.5 * Math.min(1, v / 14)), Math.sqrt(2 * jerk0 * e) * 0.9, e * 2);
    else {
      want = e > -0.05 && soon > v - 0.05 ? e : Math.max(-3.5, Math.min(0, (soon * soon - v * v) / 8 + e * 1.2));
      jerk = e < -2 ? 6 : 2.5;
    }
    if (want < -3 && b.acc > 0) b.acc = 0;
    b.acc += Math.min(jerk * dt, Math.max(-jerk * dt, want - b.acc));
    b.v = Math.max(0, v + b.acc * dt);
    if (b.v === 0 && b.acc < 0) b.acc = 0;
  }

  private finish(b: LiveBus) {
    if (this.hooks.ridden() === b) { b.v = 0; this.place(b); this.hooks.finished(b); return; }
    b.done = true;
    b.trip.t = b.pattern.duration;
  }

  private carryOn(b: LiveBus, retire = false) {
    const old = b.trip, moving = !old.dwelling, from = b.atStop ?? old.pattern.calls[old.pattern.calls.length - 1].stop.data;
    const tr = continueRun(this.sim, old, retire);
    if (!tr) return false;
    if (!tr.leaving) this.carried.set(b, this.sim.now + MAKE_ROOM);
    const next = tr.pattern, shift = tr.way!.shift;
    old.t = old.pattern.duration;
    b.trip = tr; b.pinned = false; b.called = undefined;
    this.release(old);
    if (b.swing) b.swing = { ...b.swing, from: b.swing.from + shift };
    b.passed = null; b.waited = 0; b.yielded = null; b.lead = 0;
    b.vehicle.label = tr.leaving ? 'Not in service' : `${next.route.shortName} ${next.headsign}`;
    b.serve = tr.dwelling; b.decided = tr.dwelling ? tr.i : -1;
    if (tr.dwelling) b.dwell = 4;
    else if (!moving) { b.release = RELEASE; this.ctx.events.emit('transit:depart', { bus: b, stop: from }); }
    return true;
  }

  private signalGap(b: LiveBus, half: number, dt: number) {
    const path = driven(b.trip), front = b.trip.s + half, w = this.ctx.services.world;
    for (const j of path.junctions) {
      const d = j.s - front - j.back;
      if (d < -3) continue;
      if (d > 70) break;
      if (b.passed === j) continue;
      b.signal = j.kind === 'stop' ? 'stop' : 'light';
      if (j.kind === 'stop') {
        if (d < 2.6 && b.v < 0.5 && (b.waited += dt) > (b.called === undefined ? 1.2 : 0.5)) { b.passed = j; b.waited = 0; continue; }
        return Math.max(0, d);
      }
      const st = w.signal(j.node, j.road);
      if (st === 'none') continue;
      if (st === 'red' || (st === 'yellow' && d > (b.v * b.v) / 5)) {
        if (b.v < 0.5) b.waited += dt;
        if (b.waited > (this.hooks.ridden() === b ? 45 : 75)) { b.passed = j; b.waited = 0; return Infinity; }
        return Math.max(0, d);
      }
      b.waited = 0;
      if (d < 4) { b.passed = j; return Infinity; }
      return Infinity;
    }
    return Infinity;
  }

  private obstacle(b: LiveBus, half: number) {
    const out = { gap: Infinity, v: 0, ped: false };
    b.blocker = null;
    const { vehicles, pedestrians, player } = this.ctx.services, path = driven(b.trip);
    const look = 14 + b.v * 3.2, width = Math.min(1.4, (b.vehicle.size.x || 2.6) / 2);
    const near = vehicles.near(b.x, b.z, Math.max(55, look + b.half + 16)).filter((v) => v !== b.vehicle && Math.abs(v.position.y - b.y) < 4);
    const peds = (b.shared ? null : pedestrians?.near(b.x, b.z, Math.min(look, 40) + b.half)) ?? [];
    const onFoot = player.mode === 'foot' || player.mode === 'locked';
    const pp = player.position, pl = onFoot && Math.hypot(pp.x - b.x, pp.z - b.z) < look + b.half;
    if (!near.length && !peds.length && !pl) return out;

    const n = Math.ceil(look / 2), cx = corridor;
    for (let k = 0; k <= n; k++) { const s = b.trip.s + half + k * 2, o = b.swing ? this.offset(b, s) : 0; path.at(s, tmp2); cx[k * 4] = tmp2.x - tmp2.dz * o; cx[k * 4 + 1] = tmp2.z + tmp2.dx * o; cx[k * 4 + 2] = tmp2.dx; cx[k * 4 + 3] = tmp2.dz; }
    const hit = (x: number, z: number, r: number) => {
      for (let k = 0; k <= n; k++) {
        const rx = x - cx[k * 4], rz = z - cx[k * 4 + 1], dx = cx[k * 4 + 2], dz = cx[k * 4 + 3];
        const along = rx * dx + rz * dz;
        if (along < -1.2 || along > 1.2) continue;
        if (Math.abs(rx * -dz + rz * dx) < width + r) return k * 2 + along;
      }
      return -1;
    };
    const take = (gap: number, v: number, who: LiveBus['blocker']) => { if (gap < out.gap) { out.gap = Math.max(0, gap); out.v = v; b.blocker = who; } };
    const j = this.buses.length > 1 ? path.junctions.find((j) => j.s - b.trip.s - half - j.back > -1) : undefined;

    for (const v of near) {
      const other = this.byVehicle.get(v);
      const [fx, fz] = yawForward(v.yaw), dot = fx * b.dx + fz * b.dz, len = (v.size.z || 4.5) / 2, w = Math.min(1.4, (v.size.x || 1.9) / 2);
      const rx = v.position.x - b.x, rz = v.position.z - b.z, ahead = rx * b.dx + rz * b.dz;
      if (j && other && other !== b.yielded) {
        const d = j.s - b.trip.s - half - j.back;
        if (d < 30 && d > (b.v * b.v) / 7 - 1 && !other.trip.dwelling && dot < 0.8 && driven(other.trip).junctions.some((k) => {
          const into = other.trip.s - k.s;
          return k.node === j.node && k.road !== j.road && into > -k.back - (other.half - other.back) && into < k.back + other.half + other.back;
        }) && !(dot < -0.8 && Math.abs(driven(other.trip).turn(other.trip.s, other.trip.s + 25)) < 0.6 && Math.abs(path.turn(j.s - j.back, j.s + j.back + 8)) < 0.6)) take(d, 0, other);
      }
      if (ahead < 0) continue;
      if (dot < -0.6 && Math.abs(rx * -b.dz + rz * b.dx) > 1.6) continue;
      if (other && other === b.yielded) continue;
      let g = -1;
      if (other?.back) {
        const op = driven(other.trip), tail = other.trip.s - other.back - other.half;
        for (let o = 0.7; o < len * 2; o += 2.5) {
          op.at(tail + o, tmp2);
          const l = this.offset(other, tail + o), h = hit(tmp2.x - tmp2.dz * l, tmp2.z + tmp2.dx * l, w * 0.75);
          if (h >= 0 && (g < 0 || h < g)) g = h;
        }
      } else {
        const span = len - w * 0.5, n2 = Math.max(2, Math.ceil(span / 2));
        for (let k = 0; k <= n2; k++) {
          const o = -span + (2 * span * k) / n2, h = hit(v.position.x + fx * o, v.position.z + fz * o, w * 0.75);
          if (h >= 0 && (g < 0 || h < g)) g = h;
        }
      }
      if (g < 0) continue;
      take(g - w * 0.5 - (b.back ? 3.5 : 3), Math.max(0, v.speed * dot), other ?? v);
    }
    if (pl) { const g = hit(pp.x, pp.z, 0.5); if (g >= 0) take(g - 3, 0, 'person'); }
    if (b.pedWait < 15 && !b.shared) for (const ped of peds) {
      if (Math.abs(ped.position.y - b.y) > 3) continue;
      const g = hit(ped.position.x, ped.position.z, 0.3);
      if (g >= 0 && g - 3 < out.gap) { take(g - 3, 0, 'person'); out.ped = true; }
    }
    return out;
  }

  summon(p: Pattern, i: number, lead: number, prefer?: Trip | null): LiveBus | null {
    const c = p.calls[i];
    if (prefer?.live) return this.spawn(prefer);
    let t = c.arrive - lead;
    if (t < 0) t = p.path.loop ? t + p.cycle : 0;
    const old = prefer && !prefer.extra && !prefer.live ? prefer : null;
    const tr = old ?? this.sim.addExtra(p, t);
    const before = tr.t;
    tr.t = t;
    this.sim.advance(tr, 0);
    for (let k = 0; k < 8; k++) {
      if (this.room(tr) || tr.t < 3) break;
      this.sim.advance(tr, -3);
    }
    if (old) tr.delay = Math.max(-p.headway * 0.4, Math.min(p.headway * 0.4, tr.delay - (tr.t - before)));
    tr.holdUntil = 0;
    const b = this.spawn(tr, true);
    if (b) b.pinned = true;
    return b;
  }
}
const corridor = new Float64Array(4 * 64);
