import type { Road, XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Interaction } from '../../../core/interactions.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Appearance } from '../../characters/api.ts';
import type { TripCover } from '../../hud/api.ts';
import { distance } from '../../hud/util.ts';
import type { Chauffeur, ChauffeurDrive, ChauffeurPlan, KerbStop } from '../../traffic/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { besideDriver, carries } from '../../vehicles/bugseat/passengers.ts';
import type { BookingDriver, BookingTier } from '../cabby-core/api.ts';
import { CABBY_COLOR } from '../cabby-core/parts.ts';
import { dist } from '../graph.ts';
import type { PackHost } from '../packs.ts';
import { chased, kept } from '../peaceful-cabby/index.ts';
import { boardWithF, guard, ignorePolice, keepBooked } from '../peaceful-cabby/booked.ts';
import { isCarRoad } from '../sites.ts';
import { Booking, NO_STREET, replanned, UNREACHABLE, type Trip, type Underway } from './booking.ts';
import { aCar, Cars, paintOf } from './cars.ts';
import { ahead, ask, CLOSER, faces, leftOf, safely, sound, spot, standsAt, type Ask, type Start } from './chauffeur.ts';
import { driverFor, driverOf, keepDriver } from './drivers.ts';
import { FLAG_FALL, LINES, minutes, rideSeconds, SHORTEST, type Place } from './fare.ts';
import { holdAboard, retireCabs } from './hooks.ts';
import { kerbSide, pavedAround } from './kerb.ts';
import { cabbyMenu } from './menu.ts';
import { Passenger } from './passenger.ts';
import { earlyFare, TIERS } from './tiers.ts';
import { braking, costTo, stopAhead, upstream, type Traffic } from './traffic.ts';

export const OWNER = 'cabby';
const WALK = 220;
const PATIENCE = 60;
const NEARBY = 22;
const SHORT = 120;
const GRACE = 8, OFF = 12;

const street = (r: Road) => isCarRoad(r) && r.kind !== 'service';
const xz = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];

type Phase = 'coming' | 'waiting' | 'boarding' | 'choosing' | 'riding' | 'stopping' | 'leaving';
interface Job {
  v: Vehicle; phase: Phase; t: number; still: number; leg: number;
  done: boolean | null;
  pickup: XZ; trip: Trip | null; rider: Passenger | null;
  driver: BookingDriver; look: Appearance; tier: BookingTier;
  left: (at: XZ) => number; pace: number;
  was?: XZ; driven: number; last: XZ; retries: number; chatted: boolean; grumbled: boolean;
  kept?: { at: XZ | null; name: unknown; mine: XZ };
  unmark?: () => void;
  expect: number; start: XZ; rescued: boolean;
  halt?: { from: XZ; yaw: number; most: number; goal: XZ; ease: number; wait: number };
  meet: XZ;
  ch?: Chauffeured;
}
interface Gone { v: Vehicle; wait: number; t: number; sent: boolean }
interface Chauffeured { drive: ChauffeurDrive | null; stop: KerbStop | null; lost?: number }

export class CabbyRides {
  private h: PackHost;
  private ctx: Ctx;
  private rng: () => number;
  private cars: Cars;
  readonly booking: Booking;
  job: Job | null = null;
  private gone: Gone[] = [];
  private spared: { v: Vehicle; t: number }[] = [];
  private skipping = false;
  private metric = false;
  private previous = '';
  private prompts: Interaction[] = [];
  private hooked = false;

  constructor(h: PackHost) {
    this.h = h; this.ctx = h.ctx; this.rng = h.ctx.rng('cabby-book');
    this.cars = new Cars(h.ctx.services.vehicles, h.ctx.assets?.entries, this.rng);
    const rides = this;
    this.booking = new Booking(h, {
      get now() { return rides.underway(); },
      refusal: () => this.refusal(), kerb: (p) => this.kerb(p), waypoint: () => this.waypoint(),
      call: (t) => this.call(t), go: (t) => !!this.job && this.go(this.job, t), refuse: (why) => this.refuse(why),
      cancel: () => this.cancel(), pullOver: () => this.pullOver(), skip: () => this.skip(), charge: (n, what) => this.charge(n, what), ready: (t) => this.cars.ready(t),
    }, () => this.summary);
    try { this.metric = !!JSON.parse(localStorage.getItem('commons-campus.hud.v1') ?? '{}').metric; } catch {   }
    const I = { add: (i: Interaction) => { this.prompts.push(i); this.ctx.interactions.add(i); } }, on = (...p: Phase[]) => !!this.job && !this.skipping && p.includes(this.job.phase);
    I.add({ label: 'Get in your ride', at: () => this.job?.v.position ?? this.P.position, radius: 8, priority: 4, reach: false,
      enabled: () => on('waiting') && this.P.mode === 'foot', run: () => this.board() });
    I.add({ label: () => (this.job?.phase === 'choosing' ? 'Choose destination' : 'Ride options'), at: null, priority: 5,
      enabled: () => on('choosing', 'riding'), run: () => this.open() });
    I.add({ label: () => (this.job?.phase === 'riding' ? 'Stop here' : 'Get out'), action: 'vehicle', at: null, priority: 5,
      enabled: () => on('choosing', 'riding'), run: () => this.pullOver() });
    const f = boardWithF(this.ctx, this.prompts[0]);
    if (f) this.prompts.push(f);
    ignorePolice(this, this.ctx);
    guard(this.ctx, (v) => { if (this.job?.v === v && this.prompts[0].enabled?.()) this.board(); });
    this.ctx.events.on('hud:waypoint', ({ at }) => this.redirect(at));
    this.ctx.events.on('activity:start', () => this.abort());
    this.ctx.events.on('vehicle:enter', ({ vehicle }) => { if (this.job?.v === vehicle) this.abort(); });
  }

  private get S() { return this.ctx.services; }
  private get T(): Traffic { return this.S.traffic; }
  private get C(): Chauffeur | undefined { return this.S.traffic?.chauffeur; }
  private cost(from: XZ, yaw: number, to: XZ, v?: Vehicle) { return costTo(this.T, () => this.booking.routes.g, from, yaw, to, v, this.booking.route); }
  private get P() { return this.S.player; }
  private away(m: number) { return distance(m, this.metric); }
  private say(all: string[]) { const lines = kept(all); this.h.hud.subtitle(this.job?.driver.name ?? 'Driver', lines[Math.floor(this.rng() * lines.length)], 3, this.job?.driver.gender); }
  private told() { const ph = this.S.phone; return !!ph && !!this.booking.api.opener && (!ph.prefs?.quiet || ph.current === 'cabby'); }
  private refuse(why: string) { this.h.eco.cue('error'); this.h.hud.toast(why, 3); return false; }
  private alive(v: Vehicle) { return this.S.vehicles.all.includes(v); }
  private driven(v: Vehicle) { return v.driver !== 'player' && (!!this.C?.has(v) || (v.driver === 'ai' && !!this.S.traffic.info?.(v))); }

  refusal() {
    if (this.h.indoors) return 'Head outside to book a Cabby';
    if (this.P.mode !== 'foot' || this.P.dead) return 'Get out and stand on foot first';
    if (chased(this.S.police?.level)) return 'Cabby drivers won’t stop during a police chase';
    if (this.h.active) return 'Finish or abandon the current activity first';
    if (this.ctx.state.money < FLAG_FALL) return 'Not enough money for a ride';
    return '';
  }

  get riding() { return !!this.job; }

  get summary() {
    const j = this.job;
    if (!j) return `Book a ride, from $${FLAG_FALL}`;
    const who = j.driver.name;
    if (j.phase === 'coming') return `${who} is ${this.away(dist(xz(j.v), this.h.here))} away`;
    if (j.phase === 'waiting') return `${who} is waiting in ${aCar(j.driver.car)}`;
    if (j.phase === 'stopping' || j.phase === 'leaving') return 'Your ride is ending';
    return j.trip ? `On the way to ${j.trip.to.name}` : 'Choose where to go';
  }

  private underway(): Underway | null {
    const j = this.job;
    if (!j) return null;
    const at = xz(j.v);
    const u: Underway = { phase: j.phase, driver: j.driver, tier: j.tier, pickup: j.pickup, trip: j.trip, driven: j.driven, at, left: j.left(at), pace: j.pace, skipping: this.skipping, v: j.v };
    const d = j.ch?.drive;
    if (d) { u.eta = leftOf(d).seconds; u.path = d.plan.path; }
    return u;
  }


  private free(v: Vehicle, tier: BookingTier) {
    if (v.owner !== 'traffic' || v.driver !== 'ai' || v.unoccupied || v.health < 70 || !v.cabin || !this.cars.suits(v, tier)) return false;
    if (carries(v as Parameters<typeof carries>[0]) || besideDriver(v as Parameters<typeof carries>[0])) return false;
    const i = this.S.traffic.info?.(v);
    return !!i && (!i.doing || i.doing === 'none') && i.personality !== 'aggressive' && !this.S.traffic.driver?.(v) && !this.S.vehicles.status?.(v).locked;
  }

  private guessable(v: Vehicle) {
    if (this.T.tripCost) return true;
    const i = this.T.info?.(v);
    return !!i && !i.indicator && i.waiting !== 'yield';
  }

  private swap(j: Job) {
    j.expect = Infinity;
    j.unmark?.(); j.unmark = undefined;
    const next = this.summon(j.ch ? j.meet : j.pickup, j.tier, j.start, j.trip);
    if (!next) { this.mark(j); return false; }
    next.expect = Infinity;
    this.book(next, j.trip);
    this.dismiss(j);
    if (!this.told()) this.h.hud.toast(`${j.driver.name} got held up. ${next.driver.name} is on the way in ${aCar(next.driver.car)}`, 4);
    this.booking.changed();
    return true;
  }

  private rescue(j: Job) {
    const v = j.v;
    if (j.rescued || this.seen(xz(v))) return false;
    j.rescued = true;
    if (j.ch && this.C) {
      const a = this.meeting(j.meet, j.trip), list = this.starts(this.C, a, CLOSER).filter((q) => !this.seen(spot(q)));
      for (const q of list.slice(0, 3)) {
        j.leg++;
        this.T.release(v);
        v.driver = 'ai'; v.setKinematic(true);
        v.place(q.x, q.y, q.z, q.yaw, 0);
        if (!this.send(j, j.meet, a)) continue;
        j.t = 0;
        this.book(j, j.trip);
        return true;
      }
      if (list.length) j.done = false;
      return false;
    }
    for (const s of upstream(this.ctx.geo, j.pickup, [90, 70, 120, 50], true)) {
      if (this.seen(s.at) || dist(s.at, this.h.here) < 40) continue;
      const q = this.S.vehicles.findSpawnSpot?.(v.kind, s.at[0], s.at[1], { where: 'lane', yaw: s.yaw, radius: 15 });
      if (!q || Math.abs(wrapAngle(q.yaw - s.yaw)) > 0.8 || this.seen([q.x, q.z])) continue;
      j.leg++;
      this.T.release(v);
      v.driver = 'ai'; v.setKinematic(true);
      v.place(q.x, q.y, q.z, q.yaw, 0);
      if (!this.send(j, j.pickup)) return false;
      j.t = 0;
      this.measure(j, j.pickup);
      return true;
    }
    return false;
  }

  private kerb(p: XZ, r = WALK): XZ | null {
    const c = this.h.sites.curb(p, r);
    return c ? c.lane : null;
  }

  private meeting(pickup: XZ, trip: Trip | null) { return ask(pickup, this.h.here, trip?.plan?.yaw); }

  private starts(C: Chauffeur, a: Ask, range: { least?: number; most?: number } = {}): Start[] {
    const o = { near: a.near, ...range }, list = a.arrive === undefined ? [] : safely(() => C.starts(a.to, { ...o, arrive: a.arrive })) ?? [];
    return list.length ? list : safely(() => C.starts(a.to, o)) ?? [];
  }

  private book(j: Job, trip: Trip | null) {
    if (!trip) { j.trip = null; return; }
    const d = j.ch?.drive;
    if (!d) { j.trip = { ...trip, wait: rideSeconds(j.left(xz(j.v))) * j.pace }; return; }
    j.pickup = spot(d.plan.stop);
    j.trip = { ...this.refit(trip, j.pickup, d.plan.stop.yaw), wait: leftOf(d).seconds };
  }

  private refit(t: Trip, from: XZ, yaw: number, v?: Vehicle): Trip {
    const C = this.C;
    if (!C || (t.plan && Math.abs(wrapAngle(t.plan.yaw - yaw)) < 0.8 && (!t.plan.path.length || dist(t.plan.path[0], from) < 40))) return t;
    const p = safely(() => C.plan({ ...ask(t.goal, t.to.at), from, yaw, ...(v && { v }) }));
    return p ? replanned(t, p) : t;
  }

  private recruit(C: Chauffeur, pickup: XZ, tier: BookingTier, a: Ask): { v: Vehicle; plan: ChauffeurPlan }[] {
    const gap = (v: Vehicle) => Math.hypot(v.position.x - pickup[0], v.position.z - pickup[1]);
    const guess = (v: Vehicle) => { const [fx, fz] = yawForward(v.yaw), d = gap(v) || 1; return d * (1.5 - 0.5 * ((fx * (pickup[0] - v.position.x) + fz * (pickup[1] - v.position.z)) / d)); };
    const out: { v: Vehicle; plan: ChauffeurPlan }[] = [];
    for (const v of this.S.vehicles.near(pickup[0], pickup[1], 260).filter((v) => gap(v) > 25 && this.free(v, tier)).sort((p, q) => guess(p) - guess(q)).slice(0, 4)) {
      const plan = safely(() => C.plan({ ...a, from: xz(v), yaw: v.yaw, v }));
      if (plan && plan.seconds < NEARBY) out.push({ v, plan });
    }
    return out.sort((p, q) => p.plan.seconds - q.plan.seconds);
  }

  private hire(v: Vehicle, pickup: XZ, tier: BookingTier, cost: number, paint: string, a?: Ask): Job | null {
    const { seed, gender, look } = driverOf(this.S.characters, v);
    const worn = paintOf(v) || paint, driver = driverFor(seed, tier, this.cars.describe(v, worn), worn, this.previous, gender);
    const j: Job = { v, phase: 'coming', t: 0, still: 0, leg: 0, done: null, pickup, trip: null, rider: null, driver, look, tier, left: () => 0, pace: 1, expect: 0, start: xz(v), meet: pickup, rescued: false, driven: 0, last: xz(v), retries: 0, chatted: false, grumbled: false };
    if (!this.send(j, pickup, a)) return null;
    this.measure(j, pickup, cost);
    j.expect = j.left(xz(v));
    v.owner = OWNER;
    keepBooked(this.ctx, v);
    this.S.vehicles.setDamageRules?.(v, { scale: 0, floor: Math.min(v.health, 40) });
    this.mark(j);
    this.previous = driver.name;
    j.look = keepDriver(this.S.characters, v, look, driver);
    return (this.job = j);
  }

  private mark(j: Job) {
    const v = j.v, at: XZ = [0, 0];
    j.unmark = this.h.hud.addMarker({ id: 'cabby:ride', at: () => { at[0] = v.position.x; at[1] = v.position.z; return at; }, kind: 'car', icon: 'car', color: CABBY_COLOR, label: `Your Cabby · ${j.driver.name}` });
  }

  private measure(j: Job, to: XZ, cost?: number) {
    const at = xz(j.v), v = j.v, T = this.T;
    if (j.ch?.drive) { j.left = () => (j.ch?.drive ? leftOf(j.ch.drive).metres : 0); j.pace = 1; return; }
    j.left = this.booking.routes.toward(at, to);
    const usual = rideSeconds(j.left(at)), c = !T.tripCost ? 0 : cost ?? T.tripCost(at[0], at[1], v.yaw, to[0], to[1], v);
    j.pace = c > 0 && Number.isFinite(c) && usual > 1 ? Math.min(2.5, Math.max(0.6, (c * 1.2 + 3) / usual)) : 1;
  }

  private brake(j: Job) {
    const T = this.T, v = j.v;
    if (!this.driven(v)) return false;
    if (!T.pullUp) {
      const at = xz(v), to = stopAhead(this.ctx.geo, at, v.yaw, v.speed);
      j.halt = { from: at, yaw: v.yaw, most: (to ? dist(at, to) : 0) + braking(v.speed) * 0.5 + 15, goal: to ?? j.trip!.goal, ease: 0, wait: 0 };
      if (to) this.send(j, to); else this.ease(j);
      return true;
    }
    const leg = ++j.leg;
    j.done = null; j.still = 0;
    void T.pullUp(v, 0).then((ok) => { if (j.leg === leg) j.done = ok; });
    return true;
  }

  private ease(j: Job) {
    const k = j.halt!;
    k.ease = Math.max(0.6, (k.ease || j.v.speed) - 1.6); k.wait = 0.4;
    const leg = ++j.leg;
    j.done = null;
    void this.T.driveTo(j.v, k.goal[0], k.goal[1], { speed: k.ease }).then((ok) => { if (j.leg === leg) j.done = ok; });
  }

  private settling(j: Job, dt: number) {
    const k = j.halt, v = j.v;
    if (!k) return false;
    if (k.ease) {
      if (v.speed < 1.5) return true;
      if ((k.wait -= dt) <= 0 && j.done === null) this.ease(j);
      return false;
    }
    if (j.done === false || dist(k.from, xz(v)) > k.most || Math.abs(wrapAngle(v.yaw - k.yaw)) > 1.2) {
      k.goal = j.trip!.goal;
      this.ease(j);
    }
    return false;
  }

  private send(j: Job, to: XZ, a: Ask = { to }) {
    const C = this.C;
    if (C) {
      const d = this.order(j, () => C.drive(j.v, a));
      if (!d) { if (j.ch && !j.ch.drive && j.phase === 'riding') j.done = false; return false; }
      this.follow(j, d);
      return true;
    }
    const leg = ++j.leg;
    j.done = null; j.still = 0;
    void this.S.traffic.driveTo(j.v, to[0], to[1]).then((ok) => { if (j.leg === leg) j.done = ok; });
    return this.driven(j.v);
  }

  private order(j: Job, ask: () => ChauffeurDrive | null) {
    const d = safely(ask);
    if (!d || sound(d)) return d;
    this.unseat(j);
    const again = safely(ask);
    if (!again || sound(again)) return again;
    this.unseat(j);
    return null;
  }

  private unseat(j: Job) {
    const v = j.v, speed = v.speed, { x, y, z } = v.position, yaw = v.yaw;
    j.leg++;
    if (j.ch?.drive) j.ch = { drive: null, stop: j.ch.drive.plan.stop };
    this.T.release(v);
    v.driver = 'ai'; v.setKinematic(true);
    v.place(x, y, z, yaw, speed);
  }

  private further(j: Job, C: Chauffeur, path: readonly XZ[]) {
    const v = j.v, way = ahead(path, xz(v));
    let gone = 0;
    const want = braking(v.speed) + 60;
    for (let i = 1; i < way.length; i++) {
      const [a, b] = [way[i - 1], way[i]], len = dist(a, b);
      if (gone + len < want && i < way.length - 1) { gone += len; continue; }
      const k = len > 0 ? Math.min(1, (want - gone) / len) : 1, to: XZ = [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
      return this.order(j, () => C.drive(v, ask(to, to)));
    }
    return null;
  }

  private follow(j: Job, d: ChauffeurDrive) {
    const leg = ++j.leg;
    j.done = null; j.still = 0;
    j.ch = { drive: d, stop: null };
    void d.done.then((ok) => { if (j.leg === leg) j.done = ok; }, () => { if (j.leg === leg) j.done = false; });
  }

  private doubt(j: Job, at: XZ, goal: XZ) {
    if (j.done !== true) return;
    const k = j.ch?.drive?.plan.stop;
    if (dist(at, k ? spot(k) : goal) > SHORT) j.done = false;
  }

  call(trip: Trip | null = null) {
    const why = this.refusal();
    if (why) return this.refuse(why);
    if (this.job) return false;
    const here = this.h.here, pickup = this.kerb(here), tier = trip?.tier ?? 'standard';
    if (!pickup) return this.refuse(NO_STREET);
    let j: Job | null = null;
    const C = this.C;
    if (C) {
      const a = this.meeting(pickup, trip), near = this.recruit(C, pickup, tier, a);
      const take = (l: typeof near) => { for (const { v, plan } of l.slice(0, 2)) { const got = this.hire(v, pickup, tier, plan.seconds, '', a); if (got) return got; } return null; };
      j = take(near.filter((n) => faces(n.plan, a.arrive))) ?? this.summon(pickup, tier, undefined, trip) ?? take(near.filter((n) => !faces(n.plan, a.arrive)));
    } else {
      const gap = (v: Vehicle) => Math.hypot(v.position.x - pickup[0], v.position.z - pickup[1]);
      const near = this.S.vehicles.near(pickup[0], pickup[1], 220).filter((v) => this.free(v, tier) && this.guessable(v))
        .sort((a, b) => Math.abs(gap(a) - 70) - Math.abs(gap(b) - 70)).slice(0, 4)
        .map((v) => ({ v, cost: this.cost(xz(v), v.yaw, pickup, v) })).sort((p, q) => p.cost - q.cost);
      if (near[0] && near[0].cost < NEARBY) j = this.hire(near[0].v, pickup, tier, near[0].cost, '');
      j ??= this.summon(pickup, tier);
    }
    if (!j) return this.refuse('No driver can reach you here. Try another street.');
    this.book(j, trip);
    const walk = dist(here, j.pickup), road = this.h.sites.streetAt(j.pickup);
    this.h.hud.toast(`${j.driver.name} is on the way in ${aCar(j.driver.car)}${road ? `. Pickup on ${road}` : ''}${walk > 30 ? `, ${this.away(walk)} away` : ''}`, 4);
    this.booking.changed();
    return true;
  }

  cancel() {
    const j = this.job;
    if (!j || (j.phase !== 'coming' && j.phase !== 'waiting')) return;
    this.dismiss(j);
    if (this.S.phone?.current !== 'cabby') this.h.hud.toast('Ride cancelled', 2);
  }

  private summon(pickup: XZ, tier: BookingTier, avoid?: XZ, trip: Trip | null = null): Job | null {
    const C = this.C;
    if (C) {
      const a = this.meeting(pickup, trip), V = this.S.vehicles, all = this.starts(C, a);
      const rank = (q: Start) => (avoid && dist(spot(q), avoid) < 60 ? 1 : 0);
      const list = all.map((q, i) => ({ q, i, k: rank(q) })).sort((m, n) => m.k - n.k || m.i - n.i).slice(0, 4);
      if (!list.length) return null;
      const car = this.cars.order(tier);
      for (const { q } of list) {
        const v = V.spawn(car.kind, q.x, q.z, q.yaw, { owner: OWNER, kinematic: true, driver: 'ai', y: q.y, color: car.color, ...(car.modelId ? { modelId: car.modelId } : {}), room: { rear: true } });
        const j = this.hire(v, pickup, tier, q.seconds, car.color, a);
        if (j) return j;
        V.remove(v);
      }
      return null;
    }
    const g = this.h.sites.graph('car'), V = this.S.vehicles;
    if (g.empty) return null;
    const car = this.cars.order(tier);
    const tree = g.tree(g.nearest(pickup), 260), spots: { at: XZ; yaw: number; score: number; bent?: boolean }[] = [];
    for (const [n, len] of tree.len) {
      if (len < 80 || len > 240) continue;
      const at = g.nodes[n].at;
      if (dist(at, this.h.here) < 60 || (avoid && dist(at, avoid) < 80)) continue;
      const ids = tree.pathTo(n), next = g.nodes[ids[ids.length - 2]]?.at;
      if (!next) continue;
      spots.push({ at, yaw: yawFromDir(next[0] - at[0], next[1] - at[1]), score: Math.abs(len - 130) + (this.seen(at) ? 300 : 0) + this.rng() * 30 });
    }
    for (const s of upstream(this.ctx.geo, pickup, [130, 100, 170, 210], true)) if (dist(s.at, this.h.here) >= 60 && !(avoid && dist(s.at, avoid) < 80)) spots.push({ ...s, score: (s.bent ? -20 : -60) + (this.seen(s.at) ? 300 : 0) + this.rng() * 30 });
    spots.sort((a, b) => a.score - b.score);
    const tried: XZ[] = [], fit: { x: number; y: number; z: number; yaw: number; score: number; cost: number }[] = [];
    let spare: (typeof fit)[number] | undefined;
    for (const s of spots) {
      if (tried.length >= (this.T.tripCost ? 8 : 12) || (fit.length >= 2 && fit[0].score < 300)) break;
      if (tried.some((p) => dist(p, s.at) < 40)) continue;
      tried.push(s.at);
      const q = V.findSpawnSpot?.(car.kind, s.at[0], s.at[1], { where: 'lane', yaw: s.yaw, radius: 25 });
      const sure = !this.T.tripCost && s.bent === false && !!q && Math.abs(wrapAngle(q.yaw - s.yaw)) < 0.8;
      const cost = !q ? Infinity : sure ? rideSeconds(dist([q.x, q.z], pickup)) / 1.2 : this.cost([q.x, q.z], q.yaw, pickup);
      if (q && cost < 60) fit.push({ ...q, cost, score: cost - (sure ? 10 : 0) + (this.seen([q.x, q.z]) ? 300 : 0) });
      else if (q && !this.T.tripCost && (!spare || cost < spare.cost)) spare = { ...q, cost, score: cost };
      fit.sort((a, b) => a.score - b.score);
    }
    if (!fit.length && spare) fit.push(spare);
    for (const q of fit) {
      const v = V.spawn(car.kind, q.x, q.z, q.yaw, { owner: OWNER, kinematic: true, driver: 'ai', y: q.y, color: car.color, ...(car.modelId ? { modelId: car.modelId } : {}), room: { rear: true } });
      const j = this.hire(v, pickup, tier, q.cost, car.color);
      if (j) return j;
      V.remove(v);
    }
    return null;
  }

  private seen(at: XZ) {
    const c = this.ctx.camera, e = c.matrixWorld.elements, dx = at[0] - c.position.x, dz = at[1] - c.position.z, d = Math.hypot(dx, dz) || 1;
    if ((-e[8] * dx - e[10] * dz) / (d * (Math.hypot(e[8], e[10]) || 1)) < 0.4) return false;
    for (let t = 15; t < d - 10; t += 10) if (this.ctx.geo.buildingAt(c.position.x + (dx * t) / d, c.position.z + (dz * t) / d)) return false;
    return true;
  }


  private waypoint() {
    const st = this.ctx.state, w = this.job?.kept ?? { at: st.waypoint, name: st.flags['hud.waypoint'] };
    return w.at ? { at: w.at, name: this.waypointName(w.at, w.name) } : null;
  }

  private waypointName(p: XZ, raw: unknown) {
    if (typeof raw !== 'string' || !raw) return '';
    if (!raw.startsWith('[')) return raw;
    try { const [x, z, n] = JSON.parse(raw); return Math.abs(x - p[0]) <= 1 && Math.abs(z - p[1]) <= 1 ? String(n) : ''; } catch { return ''; }
  }

  open() {
    const j = this.job;
    if (this.skipping) return;
    if (j && (j.phase === 'boarding' || j.phase === 'stopping' || j.phase === 'leaving')) return;
    if (this.booking.opened()) return;
    const why = j ? '' : this.booking.refusal();
    if (why) { this.refuse(why); return; }
    cabbyMenu({ hud: this.h.hud, desk: this.booking, cash: () => this.ctx.state.money, away: (m) => this.away(m),
      waypoint: () => !!this.waypoint(), ready: (t) => this.cars.ready(t) });
  }


  private enter(j: Job, phase: Phase) {
    j.phase = phase; j.t = 0; j.still = 0;
    this.booking.changed();
  }

  board() {
    const j = this.job;
    if (!j || j.phase !== 'waiting' || this.P.mode !== 'foot' || (this.P as { floored?: boolean }).floored) return;
    j.unmark?.(); j.unmark = undefined;
    j.rider = new Passenger(this.ctx, j.v);
    j.phase = 'boarding'; j.t = 0; j.still = 0;
    j.rider.board();
    this.booking.changed();
  }

  private go(j: Job, t: Trip) {
    if (j.phase !== 'choosing' && j.phase !== 'riding' && j.phase !== 'boarding') return false;
    if (this.ctx.state.money < t.fare) return this.refuse('Not enough money for that ride');
    const before = j.trip;
    if (!this.send(j, t.goal, ask(t.goal, t.to.at))) return this.refuse(UNREACHABLE);
    j.trip = j.ch?.drive ? replanned(t, j.ch.drive.plan) : t; j.retries = 0; j.last = xz(j.v); j.v.indicator = null;
    this.measure(j, t.goal);
    this.lead(j, t.to);
    this.enter(j, 'riding');
    if (!before || before.to !== t.to) this.say(LINES.go);
    return true;
  }

  private lead(j: Job, to: Place) {
    const st = this.ctx.state;
    j.kept ??= { at: st.waypoint, name: st.flags['hud.waypoint'], mine: to.at };
    j.kept.mine = [to.at[0], to.at[1]];
    st.waypoint = j.kept.mine;
    st.flags['hud.waypoint'] = JSON.stringify([Math.round(to.at[0]), Math.round(to.at[1]), to.name]);
    this.ctx.events.emit('hud:waypoint', { at: st.waypoint });
  }

  private unlead(j: Job, arrived: boolean) {
    const k = j.kept, st = this.ctx.state;
    if (!k) return;
    j.kept = undefined;
    if (st.waypoint && dist(st.waypoint, k.mine) > 1) return;
    st.waypoint = k.at && !(arrived && dist(k.at, k.mine) < 60) ? k.at : null;
    if (st.waypoint && typeof k.name === 'string') st.flags['hud.waypoint'] = k.name; else delete st.flags['hud.waypoint'];
    this.ctx.events.emit('hud:waypoint', { at: st.waypoint });
  }

  private redirect(at: XZ | null) {
    const j = this.job;
    if (!at || !j || this.skipping || (j.phase !== 'riding' && j.phase !== 'choosing') || (j.kept && dist(at, j.kept.mine) < 1)) return;
    const from = xz(j.v);
    if (dist(from, at) < SHORTEST) return;
    const name = this.ctx.state.flags['hud.waypoint'], t = this.booking.plan({ id: 'waypoint', name: this.waypointName(at, name) || this.h.sites.streetAt(at) || 'Your waypoint', at, note: 'Waypoint' });
    if (!t) return;
    if (this.ctx.state.money < t.fare) { this.refuse('Not enough money for that ride'); return; }
    j.kept = { at, name, mine: at };
    this.go(j, t);
  }

  pullOver() {
    const j = this.job;
    if (!j || this.skipping) return;
    if (j.phase === 'choosing') { this.getOut(j, 0); return; }
    if (j.phase !== 'riding') return;
    this.enter(j, 'stopping');
    this.say(LINES.stop);
    const C = this.C;
    if (C) {
      const way = j.ch?.drive?.plan.path;
      let d = this.driven(j.v) ? this.order(j, () => C.pullOver(j.v)) : null;
      if (!d && j.v.speed > 2 && way) d = this.further(j, C, way);
      if (d) this.follow(j, d); else this.halt(j);
      return;
    }
    if (j.v.speed < 1 || !this.brake(j)) this.halt(j);
  }

  private halt(j: Job) {
    const v = j.v;
    j.leg++;
    if (j.ch?.drive) j.ch = { drive: null, stop: j.ch.drive.plan.stop };
    v.driver = 'ai';
    this.S.traffic.release(v);
    v.driver = 'ai'; v.setKinematic(true);
    v.place(v.position.x, v.position.y, v.position.z, v.yaw, 0);
    j.done = true;
  }

  private getOut(j: Job, fare: number, arrived = false) {
    const paid = this.charge(fare, 'Cabby ride');
    if (fare > 0 && j.trip) this.booking.ended(j.trip, paid, j.driver, arrived, arrived ? undefined : this.h.sites.streetAt(xz(j.v)));
    this.unlead(j, arrived);
    j.phase = 'leaving'; j.t = 0; j.still = 0;
    const k = j.ch?.drive?.plan.stop ?? j.ch?.stop, v = j.v;
    this.spare(v);
    if (standsAt(v, k)) j.rider!.leave(k.side, k.kerb);
    else j.rider!.leave(kerbSide(pavedAround(this.ctx, v.position.x, v.position.z), v.position.x, v.position.z, v.yaw));
    if (j.rider!.climbing) this.booking.changed(); else this.dismiss(j);
  }

  private spare(v: Vehicle) {
    const V = this.S.vehicles;
    keepBooked(this.ctx, v);
    if (!V.setLocked || V.status?.(v).locked) return;
    V.setLocked(v, true, { hidden: true });
    this.spared.push({ v, t: 0 });
  }

  private unspare(dt: number) {
    if (!this.spared.length) return;
    this.spared = this.spared.filter((s) => {
      if (!this.alive(s.v)) return false;
      if (this.job?.v === s.v) return true;
      if ((s.t += dt) < GRACE && dist(xz(s.v), this.h.here) < OFF) return true;
      this.S.vehicles.setLocked?.(s.v, false);
      return false;
    });
  }

  private charge(fare: number, what: string) {
    const n = Math.min(fare, Math.floor(this.ctx.state.money * 100) / 100);
    if (!(n > 0) || !this.h.eco.pay(n, what)) return 0;
    this.ctx.services.audio?.play('pay', { volume: 0.7 });
    return n;
  }

  async skip(why = '') {
    const j = this.job, t = j?.trip;
    if (!j || !t || this.skipping || j.phase !== 'riding') return;
    this.skipping = true;
    const hud = this.h.hud, from = xz(j.v), left = dist(from, t.goal) * 1.25, C = this.C, d = j.ch?.drive, plan = d?.plan ?? t.plan;
    const secs = d ? leftOf(d).seconds : rideSeconds(left), end = C && plan ? spot(plan.stop) : t.goal;
    let cover: TripCover | null = null;
    try {
      cover = hud.trip?.({ kind: 'travel', kicker: `${TIERS[t.tier].name} with ${j.driver.name}`, title: t.to.name, detail: why || undefined, from, to: end,
        ...(C && plan ? { minutes: Math.max(1, Math.round(secs / 60)), ...(plan.path.length > 1 && { path: ahead(plan.path, from) }) } : { minutes: minutes(left) }), color: CABBY_COLOR, icon: 'car' }) ?? null;
      await hud.fade(1, 0.35);
      if (this.job !== j || this.P.vehicle !== j.v) { cover?.cancel(); return; }
      const env = this.S.env;
      if (env && env.timeScale > 0) env.setTime((env.time + Math.min(1, (secs * env.timeScale) / 7200)) % 24);
      j.leg++;
      if (j.ch) j.ch.drive = null;
      this.S.traffic.release(j.v);
      j.v.driver = 'ai'; j.v.setKinematic(true);
      const y = this.ctx.geo.height(end[0], end[1]);
      j.v.place(end[0], y, end[1], C && plan ? plan.stop.yaw : j.v.yaw, 0);
      this.P.attach(j.v, 'ride');
      await this.ctx.chunks.settle(end[0], end[1]);
      if (this.job !== j || this.P.vehicle !== j.v) { cover?.cancel(); return; }
      const k = C ? safely(() => C.stopAt(t.goal, t.to.at, j.v)) ?? plan?.stop ?? null : null;
      if (C) j.ch = { drive: null, stop: k };
      const q = k ?? this.S.vehicles.findSpawnSpot?.(j.v.kind, t.goal[0], t.goal[1], { where: 'lane', radius: 60 });
      if (q) { j.v.place(q.x, q.y, q.z, q.yaw, 0); this.P.attach(j.v, 'ride'); }
      this.getOut(j, t.fare, true);
    } catch (e) {
      console.warn('[cabby] skip', e); cover?.cancel();
      if (this.job === j) this.abort();
    } finally {
      this.skipping = false;
      await hud.fade(0, 0.4);
    }
  }

  abort(why = '') {
    const j = this.job;
    if (!j) return;
    this.unlead(j, false);
    j.rider?.step();
    this.dismiss(j);
    if (why) this.h.hud.toast(why, 3);
  }

  private dismiss(j: Job) {
    j.leg++;
    j.unmark?.();
    j.rider?.end();
    if (this.alive(j.v) && j.v.driver !== 'player') keepBooked(this.ctx, j.v);
    const was = this.job === j;
    if (was) this.job = null;
    this.release(j.v);
    if (was) this.booking.changed();
  }

  private release(v: Vehicle) {
    if (!this.alive(v)) return;
    this.S.vehicles.setDamageRules?.(v, null);
    if (v.driver === 'player') { v.owner = 'traffic'; return; }
    this.gone.push({ v, wait: 2.5, t: 0, sent: false });
  }

  private tidy(dt: number) {
    if (!this.gone.length) return;
    const T = this.S.traffic, here = this.h.here;
    this.gone = this.gone.filter((g) => {
      const v = g.v;
      if (this.alive(v) && v.driver === 'player' && v.owner === OWNER) v.owner = 'traffic';
      if (!this.alive(v) || v.driver === 'player' || v.owner !== OWNER) return false;
      g.t += dt;
      const at = xz(v), d = dist(at, here);
      if (d > 350 || (d > 90 && !this.seen(at)) || (g.t > 60 && !this.seen(at))) { T.release(v); this.S.vehicles.remove(v); return false; }
      if (g.sent || (g.wait -= dt) > 0) return true;
      g.sent = true; v.indicator = null;
      T.release(v); v.driver = 'ai'; v.setKinematic(true);
      if (T.cruise?.(v)) return true;
      const [fx, fz] = yawForward(v.yaw);
      for (const turn of [0, 1, -1, 2, -2]) {
        const c = Math.cos(turn), s = Math.sin(turn), r = this.ctx.geo.nearestRoad(at[0] + (fx * c - fz * s) * 400, at[1] + (fz * c + fx * s) * 400, 150, street);
        if (!r) continue;
        void T.driveTo(v, r.x, r.z).then(() => { g.sent = false; g.wait = 1; });
        if (T.info?.(v)) return true;
      }
      v.driver = 'none'; v.setKinematic(false); v.owner = 'vehicles';
      return false;
    });
  }

  private hook() {
    this.hooked = true;
    try {
      retireCabs(this.ctx, this.prompts);
      holdAboard(this.ctx, () => !!this.job?.rider && this.P.vehicle === this.job.v && this.P.mode === 'ride', (why) => this.refuse(why));
    } catch (e) { console.warn('[cabby] hooks', e); }
  }

  update(dt: number) {
    if (!this.hooked) this.hook();
    this.booking.resume();
    this.tidy(dt);
    this.unspare(dt);
    const j = this.job;
    if (!j) return;
    if (this.skipping) return;
    const v = j.v;
    if (!this.alive(v) || v.driver === 'player') { this.abort(); return; }
    if (j.rider && (this.P.vehicle !== v || this.P.dead)) { this.abort(); return; }
    j.look = keepDriver(this.S.characters, v, j.look, j.driver);
    j.t += dt;
    const at = xz(v);
    j.still = Math.abs(v.speed) < 0.5 || (j.ch && j.was && dist(at, j.was) < dt * 0.3) ? j.still + dt : 0;
    j.was = at;
    if (j.ch?.drive && j.done === null && (j.phase === 'coming' || j.phase === 'riding')) {
      if (this.C?.has(v)) j.ch.lost = 0;
      else if ((j.ch.lost = (j.ch.lost ?? 0) + dt) < 0.5) { j.rider?.update(dt); return; }
      else {
        j.leg++;
        j.done = false;
        if (v.kinematic !== false) v.place(at[0], v.position.y, at[1], v.yaw, 0);
      }
    }
    if (j.ch?.drive && j.done === null && !sound(j.ch.drive)) {
      const path = j.ch.drive.plan.path;
      this.unseat(j);
      const d = j.phase === 'stopping' && this.C ? this.order(j, () => this.C!.pullOver(v)) ?? this.further(j, this.C, path) : null;
      if (d) this.follow(j, d); else j.done = false;
    }
    switch (j.phase) {
      case 'coming': {
        if (this.h.active || (this.S.police?.level ?? 0) > 0 || this.P.mode === 'drive' || this.P.mode === 'ride') { this.abort('Your ride was cancelled'); return; }
        this.doubt(j, at, j.pickup);
        if (j.ch?.drive && j.done === null) { const k = j.ch.drive.plan.stop; if (k.x !== j.pickup[0] || k.z !== j.pickup[1]) j.pickup = spot(k); }
        const gap = dist(at, j.pickup);
        if (!this.driven(v) && !(j.ch && j.done !== null)) { this.abort('Your driver couldn’t make it'); return; }
        const by = dist(at, this.h.here);
        const held = j.ch ? j.still > 30 && gap < 40 : (j.still > 4 && (gap < 25 || by < 15)) || (j.still > 2 && by < 15 && this.T.info?.(v)?.waiting === 'ped');
        if (j.done === true || (j.done === false && by < 30 && v.speed < 4) || held) {
          if (j.done !== true) this.halt(j);
          j.pickup = at;
          if (j.ch && j.trip) j.trip = this.refit(j.trip, at, v.yaw, v);
          this.enter(j, 'waiting');
          v.honk?.();
          if (!this.told()) this.h.hud.toast(`${j.driver.name} is here${by > 15 ? `, ${this.away(by)} away` : ''} · ${j.driver.car} · ${j.driver.plate}`, 4);
          if (by > 15) this.P.focusCamera?.({ x: v.position.x, y: v.position.y, z: v.position.z }, { seconds: 1.2 });
          return;
        }
        const late = j.done === false || j.still > 30 || (j.t > Math.max(45, (j.ch?.drive?.plan.seconds ?? 0) + 25) && gap > 80);
        if (j.expect < Infinity && (late || (j.t > 3 && gap > 60 && j.left(at) > j.expect * 1.3 + 120)) && this.swap(j)) return;
        if (j.expect === Infinity && late && this.rescue(j)) return;
        if (j.done === false || j.still > 40 || j.t > 100) {
          if (by < 70 && j.done !== false) { this.halt(j); j.still = 0; return; }
          this.abort('Your driver got held up. Try booking another ride.');
        }
        return;
      }
      case 'waiting':
        v.indicator = 'hazard';
        if (j.t > PATIENCE || dist(at, this.h.here) > WALK + 150 || this.P.mode === 'drive' || this.P.mode === 'ride') this.abort('Your driver drove off');
        return;
      case 'boarding': {
        v.indicator = 'hazard';
        j.rider!.update(dt);
        if (j.rider!.climbing) return;
        if (j.trip && this.go(j, j.trip)) return;
        j.trip = null;
        this.enter(j, 'choosing');
        const hr = this.h.hour; this.say(hr >= 21 || hr < 5 ? LINES.night : LINES.hello); this.open();
        return;
      }
      case 'choosing':
        v.indicator = 'hazard';
        j.rider!.update(dt);
        return;
      case 'riding': {
        j.rider!.update(dt);
        const t = j.trip!;
        j.driven += dist(at, j.last); j.last = at;
        this.doubt(j, at, t.goal);
        if (!this.driven(v) && !(j.ch && j.done !== null)) { this.halt(j); this.getOut(j, 0); this.h.hud.toast('Your driver’s car broke down. No charge.', 3); return; }
        if (j.done === true) { this.say(LINES.there); this.getOut(j, t.fare, true); return; }
        if (j.ch?.drive && j.done === null && j.still > 12 && j.retries < 2 && this.T.info?.(v)?.waiting === 'blocked') j.done = false;
        if (j.done === false) {
          if (j.retries++ < (j.ch ? 2 : 1) && this.send(j, t.goal, ask(t.goal, t.to.at))) return;
          void this.skip('Your driver found a way round');
          return;
        }
        if (!j.chatted && j.t > 25) { j.chatted = true; this.say(/rain|storm/.test(String(this.S.env?.weather)) ? LINES.rain : LINES.chat); }
        if (!j.grumbled && j.still > 20) { j.grumbled = true; this.say(LINES.jam); this.h.hud.toast('Stuck in traffic? Open ride options to skip ahead.', 4); }
        if (j.still > 50) { if (dist(at, t.goal) < 150) { this.halt(j); this.getOut(j, earlyFare(j.driven, t.fare, t.tier)); } else void this.skip('Your driver found a way round'); }
        return;
      }
      case 'stopping':
        j.rider!.update(dt);
        j.driven += dist(at, j.last); j.last = at;
        if (this.settling(j, dt)) j.done = false;
        else if (j.done === null && (j.ch?.drive ? j.t < Math.max(20, j.ch.drive.plan.seconds + 15) && j.still < 5 : j.t < 12 && j.still < 2)) return;
        if (j.done !== true) this.halt(j);
        this.getOut(j, earlyFare(j.driven, j.trip!.fare, j.trip!.tier));
        return;
      case 'leaving':
        if (!j.rider!.update(dt)) this.dismiss(j);
        return;
      default: { const never: never = j.phase; void never; }
    }
  }
}
