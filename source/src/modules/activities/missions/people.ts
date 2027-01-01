import { addOwnPassenger, ownRide } from '../../../core/peaceful-borrow/borrow.ts';
import { personLook, personaFor, spawned, type Stamped } from '../persona.ts';
import { outsideText } from '../njobs/doorstep.ts';
import { dropStandIn, gigHeld, gigPerson } from '../play-real/jobs/gigs.ts';
import * as THREE from 'three/webgpu';
import { wearOnRide } from '../njobs/riderpack.ts';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Anim, Character, Gender, Persona } from '../../characters/api.ts';
import type { Actor, BoardOptions } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { hail, meetsCab, overdue, rideFrom } from '../bugseat/fare.ts';
import { kerbside } from '../bugseat/kerbside.ts';
import { changeCar, letFareOut, seatFare, settleFare, tendFare, tendLeaving } from '../entry-cast/fare.ts';
import type { LateClimb } from '../entry-cast/late.ts';
import { Customers } from '../play-world/gigs/customers.ts';
import { bidGreeter, knowDirector, tendGreeters } from '../play-world/gigs/greeters.ts';
import { CourierEase } from '../play-popin/courier.ts';
import { dist } from '../graph.ts';
import { leadTag, playingTag } from '../nmission/tag.ts';
import { Approach, GREET, Handovers } from '../njobs/handover.ts';
import type { Plan, Step } from '../plan.ts';
import type { Director } from '../session.ts';
import { carryingOut } from '../njobs/counter.ts';
import { rngFrom } from '../sites.ts';
import { packOnClimb, settlePack, unstrap } from '../nbridge1/climbpack.ts';
import type { Contract } from './gigs.ts';
import { wearTrays } from '../nstuck/trays.ts';
import { stroll, type Contact, type Job } from './jobs.ts';
import { jogOn, keepsJogging, type Jog } from './gigs/moves.ts';
import { makeProp, orderProp, type PropKind } from './props.ts';

const REACH = 5, APPEAR = 140, CLIMB = 2.5;
const yawTo = (a: XZ, b: XZ) => yawFromDir(b[0] - a[0], b[1] - a[1]);
const where = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];
const twoWheels = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';


class Walker implements Actor {
  readonly position: { x: number; y: number; z: number };
  yaw: number;
  vehicle: Vehicle | null = null;
  ch: Character;
  private d: Director;
  private pose: Anim;
  private now: Anim = 'idle';
  private goal?: () => XZ;
  private gap = 0.3; private pace = 1.6; private arrive?: (ok: boolean) => void; private stays = false;
  private look?: XZ;
  readonly gender: Gender;
  readonly role: string;
  readonly name?: string;
  readonly persona: Persona;
  readonly appearance: Stamped;
  get pronouns() { return this.persona.pronouns; }
  get voice() { return this.persona.voice; }

  constructor(d: Director, at: XZ, yaw: number, who: Contact) {
    this.d = d; this.yaw = yaw; this.position = d.ground(at); this.pose = who.anim;
    this.appearance = personLook(who.appearance, { name: who.name }, d.ctx.services.characters);
    this.gender = this.appearance.gender; this.role = this.appearance.role; this.name = who.name;
    this.persona = personaFor({ gender: this.gender, role: this.role, name: who.name, seed: this.appearance.seed });
    this.ch = d.ctx.services.characters.create(this.appearance);
    d.ctx.scene.add(this.ch.object);
    this.show(this.pose); this.place();
  }
  handBack(at: { x: number; y: number; z: number }, yaw: number) { Object.assign(this.position, at); this.yaw = yaw; this.now = this.pose; this.ch.play(this.pose); this.place(); }
  private show(a: Anim, v = 0) { if (a !== this.now || v) { this.now = a; this.ch.play(a, v || undefined); } }
  private place() { this.ch.object.position.set(this.position.x, this.position.y, this.position.z); this.ch.object.rotation.set(0, this.yaw, 0); }
  private go(goal: () => XZ, gap: number, pace: number, stays: boolean, arrive?: (ok: boolean) => void) { this.stop(); this.goal = goal; this.gap = gap; this.pace = pace; this.stays = stays; this.arrive = arrive; this.look = undefined; }
  walkTo(at: Parameters<Actor['walkTo']>[0], o?: { speed?: number; run?: boolean; within?: number }) {
    const p: XZ = Array.isArray(at) ? at : [at.x, at.z];
    return new Promise<boolean>((done) => this.go(() => p, o?.within ?? 0.4, o?.speed ?? (o?.run ? 4 : 1.6), false, done));
  }
  follow(target: () => Parameters<Actor['walkTo']>[0], o?: { gap?: number; speed?: number }) {
    this.go(() => { const p = target(); return Array.isArray(p) ? p : [p.x, p.z]; }, o?.gap ?? 2, o?.speed ?? 3.5, true);
  }
  stop() { const f = this.arrive; this.goal = this.arrive = undefined; f?.(false); }
  face(at: Parameters<Actor['face']>[0]) { this.look = Array.isArray(at) ? at : [at.x, at.z]; }
  play(a: Anim) { this.pose = a; }
  say() {}
  remove() { dropStandIn(this.ch); this.stop(); this.vehicle?.cabin?.release(this); this.ch.object.removeFromParent(); this.ch.dispose(); }
  enter(v: Vehicle, o?: BoardOptions) {
    v.cabin?.claim(this, o?.role ?? 'fare', { from: o?.instant ? undefined : this.position });
    addOwnPassenger(v, this);
    const seat = () => {
      const hip = v.seat, off = this.d.ctx.services.characters.seatOffset?.('drive');
      this.vehicle = v; v.object.add(this.ch.object);
      this.ch.object.visible = !!hip && !!off;
      if (hip && off) this.ch.object.position.set(-hip.x - off.x, hip.y - 0.03 - off.y, hip.z - off.z);
      this.ch.object.rotation.set(0, 0, 0);
      if (v.cabin) {
        const s = v.cabin.claim(this); addOwnPassenger(v, this);
        this.ch.object.visible = !!s && !!off;
        if (s) { v.cabin.sit(this.ch.object, s, { who: this }); if (!o?.instant) v.cabin.board(s, false, 0.8); }
      }
      this.now = 'drive'; this.ch.play('drive', 0); this.ch.update(1.5);
    };
    if (o?.instant) { this.stop(); seat(); return Promise.resolve(true); }
    return new Promise<boolean>((done) => this.go(() => this.door(v), 0.6, 3.5, false, (ok) => { if (ok) seat(); else v.cabin?.release(this); done(ok); }));
  }
  async exit() {
    const v = this.vehicle;
    if (!v) return false;
    this.vehicle = null;
    this.d.ctx.scene.add(this.ch.object);
    Object.assign(this.position, this.d.ground(this.door(v)), { y: v.position.y });
    const s = v.cabin?.claim(this);
    if (s) v.cabin!.board(s, true, 0.8);
    v.cabin?.release(this);
    this.ch.object.visible = true; this.now = 'idle'; this.ch.play('idle'); this.place();
    return true;
  }
  private door(v: Vehicle): XZ { const s = v.cabin?.claim(this), at = s && v.cabin!.doorAt(s); if (at) return [at.x, at.z]; const [fx, fz] = yawForward(v.yaw), r = v.size.x / 2 + 0.6; return [v.position.x - fz * r, v.position.z + fx * r]; }
  update(dt: number) {
    if (gigHeld(this)) return;
    if (this.vehicle) { Object.assign(this.position, { x: this.vehicle.position.x, y: this.vehicle.position.y, z: this.vehicle.position.z }); if (this.ch.object.visible) this.ch.update(dt); return; }
    const p = where(this), g = this.goal?.();
    let speed = 0, aim = this.look && yawTo(p, this.look);
    const left = g ? dist(p, g) - this.gap : 0;
    if (g && left > 0.02) {
      speed = this.pace;
      const k = Math.min(left, speed * dt) / (left + this.gap), q: XZ = [p[0] + (g[0] - p[0]) * k, p[1] + (g[1] - p[1]) * k];
      aim = yawTo(p, g);
      Object.assign(this.position, this.d.ground(q));
    } else if (g) {
      if (this.stays) aim = yawTo(p, g); else { const f = this.arrive; this.goal = this.arrive = undefined; f?.(true); }
    }
    if (aim !== undefined) this.yaw += wrapAngle(aim - this.yaw) * Math.min(1, dt * 8);
    if (!this.vehicle) { this.show(speed > 2.5 ? 'run' : speed ? 'walk' : this.pose, speed); this.place(); }
    this.ch.update(dt);
  }
}

type Mood = 'wait' | 'meet' | 'stroll' | 'board' | 'ride';
interface Person {
  a: Actor; home: XZ; mood: Mood; t: number;
  route?: XZ[]; leg: number; pause: number;
  car?: Vehicle; failed?: boolean; seated?: boolean; late?: LateClimb | null;
  door?: number;
  jog?: Jog;
  go?: Approach;
}
interface Leaving { a: Actor; t: number; away: XZ; gone: boolean; hold: number; bye: Anim; done?: boolean }

export class People {
  private d: Director;
  private job?: Job;
  private plan?: Plan;
  private step?: Step;
  private who?: Person;
  private leaving: Leaving[] = [];
  private pack?: THREE.Mesh;
  private flying?: { m: THREE.Mesh; from: THREE.Vector3; to: () => { x: number; y: number; z: number }; t: number };
  private item: PropKind = 'bag';
  private trim = false;
  private pick?: XZ;
  private moved = 0;
  private deal?: Contract;
  private linger = 0;
  private v = new THREE.Vector3();
  boarded?: () => void;

  private cast: Customers;
  constructor(d: Director) { this.d = d; this.cast = new Customers(d, this); knowDirector(d); }
  private get P() { return this.d.ctx.services.player; }
  private get reach() { const c = this.d.car(); return c ? REACH + 1 : REACH; }

  begin(job: Job, plan: Plan, trim: boolean) {
    this.end();
    this.job = job; this.plan = plan; this.trim = trim; this.pick = undefined;
    if (!job.cab) this.item = orderProp(job.shop, !!job.fragile);
    this.cast.begin(job, plan, this.item); this.eased.goods = this.cast.goods;
  }

  private spawn(c: Contact, at: XZ = c.at): Actor | null {
    const S = this.d.ctx.services;
    try {
      const own = personLook(c.appearance, { name: c.name }, S.characters);
      const look = this.job?.cab ? personLook(S.characters?.resolve?.(own, { unpacked: true }) ?? own, { gender: own.gender, role: own.role, name: c.name }, S.characters) : own;
      const who = spawned(look, c.name);
      const a = S.pedestrians?.spawnActor?.(at, c.yaw, { ...who, gender: who.gender, role: who.role, anim: c.anim, indoor: false, greet: false, invulnerable: true, crime: false });
      if (a) return gigPerson(this, this.d, a, c);
      const w = S.characters ? new Walker(this.d, at, c.yaw, c) : null;
      return w && (gigPerson(this, this.d, w, c, w), w);
    } catch (e) { console.warn('[activities] person', e); return null; }
  }
  private anim(w: Actor, want: Anim, or: Anim): Anim { return !(w instanceof Walker) && this.d.ctx.services.characters?.clipInfo?.(want) ? want : or; }

  enter(s: Step, deal?: Contract) {
    this.step = s; this.pick = s.at; this.moved = 0; this.linger = 0;
    if (!this.job) return;
    if (!this.job.people.has(s)) return;
    if (this.who) this.release();
    this.deal = deal;
  }

  private release() {
    const w = this.who;
    this.who = undefined;
    if (!w) return;
    if (!this.cast.on && !this.seen(w.a, 0)) { w.a.remove(); return; }
    letFareOut(this.d.ctx, w, (v) => this.d.hold(v));
    w.a.stop(); w.a.play('idle');
    if (this.cast.release(w.a)) return;
    this.leaving.push({ a: w.a, t: 0, away: this.d.sites.nearby(where(w.a), 20, 40, yawTo(this.d.here(), where(w.a))), gone: false, hold: 1.5, bye: 'idle' });
  }

  get at(): XZ | undefined { return this.who && this.who.mood !== 'ride' && this.who.mood !== 'board' ? where(this.who.a) : undefined; }
  get boarding() { return this.who?.mood === 'board'; }
  get count() { return this.leaving.length + this.cast.leaving + (this.who ? 1 : 0); }
  get guest(): Actor | undefined { return this.who?.a; }
  get jog(): Readonly<Jog> | undefined { return this.who?.jog; }
  handles(s: Step) { return !!this.job && (this.job.people.has(s) || (this.job.cab && this.job.deals.has(s))); }

  private near(s: Step, m = this.reach) {
    const p = this.d.here(), d0 = dist(p, this.pick ?? s.at);
    return (this.who ? dist(p, where(this.who.a)) < m : false) || (!this.who?.route && d0 < m + 2);
  }
  private arrived(s: Step) {
    if (this.d.indoors()) return !!s.site?.buildingId && this.d.ctx.services.interiors?.inside?.building.id === s.site.buildingId;
    if (!this.near(s)) return false;
    const q = this.who ? where(this.who.a) : this.pick ?? s.at;
    return this.d.ctx.interactions?.reachesSpot?.(this.P.position, q[0], q[1], this.reach, s) ?? true;
  }
  get resting() { return carryingOut(this) || this.boarding || !!this.parked || (this.linger > 0 && this.linger < 5); }

  ready(s: Step) {
    if (this.d.indoors() || playingTag(this.deal) || !this.arrived(s)) return false;
    const car = this.d.car();
    return car ? twoWheels(car) && Math.abs(car.speed) < 5 && !this.d.ctx.services.vehicles.ride?.fallen : this.P.mode === 'foot';
  }
  indoorsText(s: Step) { return this.d.indoors() && !this.job?.cab ? outsideText(s, this.d.ctx.services.interiors?.inside?.building.id, !!this.job?.deals.has(s)) : undefined; }
  hint(s: Step) {
    const car = this.d.car();
    if (!car || !this.near(s, 16)) return '';
    return twoWheels(car) ? (Math.abs(car.speed) >= 5 ? 'Slow down to hand over' : '') : 'Get out to hand it over';
  }

  private seen(a: Actor, margin: number) {
    const P = where(a), d = dist(P, this.d.here());
    if (d > 75 || this.d.indoors()) return false;
    if (d < 6 + margin) return true;
    const g = this.v.set(a.position.x, a.position.y + 1, a.position.z).project(this.d.ctx.camera);
    return g.z < 1 && Math.abs(g.x) < 1.15 && Math.abs(g.y) < 1.3;
  }

  update(dt: number) {
    if (this.parked && dt > 0) {
      const k = this.parked;
      if ((k.left -= dt) > 0 && this.d.car() === k.car && Math.abs(k.car.speed) < 8) this.d.hold(k.car); else this.parked = undefined;
    }
    tendLeaving(dt); tendGreeters(this.d.ctx, dt);
    if (this.leaving.length) this.leaving = this.leaving.filter((l) => this.goOn(l, dt));
    for (const l of this.leaving) if (l.a instanceof Walker) l.a.update(dt);
    this.handovers.update(dt);
    const job = this.job, s = this.step;
    if (!job || !s) return;
    const c = job.people.get(s), p = this.d.here();
    if (!this.who && c && dist(p, this.pick ?? s.at) < APPEAR && !this.d.indoors()) {
      const a = this.cast.on ? this.cast.take(s) : this.spawn(c);
      if (a) this.who = { a, home: c.at, mood: 'wait', t: 0, leg: 0, pause: 0, route: this.deal?.roam ? stroll(this.d.sites, this.deal.roam, rngFrom(`${this.deal.roam}`)) : undefined };
    }
    this.cast.update(dt, s);
    const w = this.who;
    if (!job.cab && c && this.ready(s)) this.linger = Math.max(this.linger, 0.001) + dt;
    if (!w || dt <= 0) return;
    if (w.a instanceof Walker) w.a.update(dt);
    if (gigHeld(w.a, w.mood)) return;
    w.t += dt;
    const at = where(w.a), gap = dist(at, p), S = this.d.ctx.services;
    switch (w.mood) {
      case 'wait': case 'stroll': {
        if (!c) break;
        const walkable = !this.P.vehicle || twoWheels(this.P.vehicle);
        if (leadTag(w, this.deal, p, dt)) break;
        if (this.deal?.soul?.jog && w.route && keepsJogging(w.jog ??= { t: 0, on: false }, w.route, gap, dt)) { w.mood = 'stroll'; jogOn(w.jog, w.a, at, p, w.route, dt); break; }
        if (!job.cab && walkable && gap < (w.jog?.spent ? 10 : GREET)) {
          w.mood = 'meet'; w.a.play('idle');
          (w.go = new Approach(w.a)).tick(dt, p);
        } else if (w.route && (w.pause -= dt) <= 0) {
          w.pause = 99; w.mood = 'stroll';
          const to = w.route[w.leg++ % w.route.length];
          void w.a.walkTo(to, { speed: this.deal?.soul?.jog && !w.jog?.spent ? 2.8 : 1.5 }).then(() => { if (w.pause > 50) w.pause = 2; });
        } else if (job.cab && meetsCab(rideFrom(job, this.plan, s), this.d.car()) && gap < 28 && gap > 5 && (w.pause -= dt) <= 0 && dist(p, this.pick ?? c.at) < 22) {
          w.pause = 1.5; w.a.play('idle');
          void w.a.walkTo(p, { speed: 4.5, within: 3.5 });
        } else if (job.cab && gap >= 28 && dist(at, w.home) > 4 && (w.pause -= dt) <= 0) {
          w.pause = 4; void w.a.walkTo(w.home, { speed: 1.8 }).then(() => { if (w.mood === 'wait') w.a.play('wave'); });
        } else if (!w.route && gap < 45) w.a.face(p);
        break;
      }
      case 'meet':
        w.go?.tick(dt, p);
        if (gap > 28 || (!w.route && dist(at, w.home) > 14) || (this.P.vehicle && !twoWheels(this.P.vehicle))) {
          w.mood = 'wait'; w.pause = 3;
          if (w.route) { w.a.stop(); w.a.play('wave'); } else void w.a.walkTo(w.home, { speed: 1.8 }).then(() => { if (w.mood === 'wait') w.a.play(c?.anim ?? 'idle'); });
        }
        break;
      case 'board': {
        const car = w.car!;
        if (Math.abs(car.speed) < 8 && this.d.car() === car) this.d.hold(car);
        const aboard = w.a.vehicle === car;
        if (aboard) w.door ??= w.t;
        if (aboard && (w.seated || w.t - w.door! > CLIMB)) this.seat(w);
        else if (w.failed || (!aboard && overdue(w.a, w.t)) || this.d.car() !== car) { if (!w.failed && this.d.car() === car) seatFare(this.d.ctx, w, car); else void ownRide(w.a, car).enter?.(car, { seat: 'passenger', role: 'fare', instant: true }); this.seat(w); }
        break;
      }
      case 'ride': {
        const car = this.d.car();
        tendFare(w, dt);
        if (car && car !== w.car && !twoWheels(car)) changeCar(this.d.ctx, w, car);
        else if (w.car && !S.vehicles.all.includes(w.car) && !car) this.release();
        break;
      }
      default: { const never: never = w.mood; void never; }
    }
    if (w.route && this.who === w && (this.moved -= dt) <= 0 && dist(s.at, at) > 3) { this.moved = 1; s.at = at; }
  }

  private seat(w: Person) {
    w.mood = 'ride';
    this.d.ctx.services.audio?.play('car_door', { volume: 0.7 });
    const s = w.car?.doors?.busy === false && w.a.vehicle === w.car ? w.car.cabin?.claim(w.a, 'fare') : null;
    if (s) w.car!.cabin!.board(s, false, 0.8);
    const f = this.boarded; this.boarded = undefined; f?.();
  }

  served(s: Step, stars = 4) {
    const job = this.job, w = this.who, S = this.d.ctx.services;
    if (!job) return;
    if (job.cab) {
      if (job.people.has(s)) {
        const car = this.d.car();
        if (!w || !car || !w.a.enter) { this.release(); return; }
        w.mood = 'board'; w.car = car; w.t = 0; w.a.play('idle');
        void hail(w.a, car, rideFrom(job, this.plan, s)).then((ok) => { if (ok) w.seated = true; else w.failed = true; });
        return;
      }
      if (w && job.deals.has(s)) {
        this.who = undefined; this.boarded = undefined; settleFare(w);
        const to = s.site && dist(s.site.at, where(w.a)) < 120 ? s.site.at : this.d.sites.nearby(where(w.a), 20, 35, s.site ? yawTo(where(w.a), s.site.at) : 0);
        const cab = w.a.vehicle, out = w.a.exit?.(cab ? { toward: kerbside(this.d.ctx, cab, to) } : undefined);
        w.a.face(this.d.here());
        w.a.play('wave');
        S.audio?.play('car_door', { volume: 0.7 });
        const l: Leaving = { a: w.a, t: 0, away: to, gone: false, hold: 1.8, bye: 'wave' };
        this.leaving.push(l);
        if (cab && w.a.vehicle) { this.parked = { car: cab, left: CLIMB }; void out?.then(() => { l.hold = l.t + 1.5; if (this.parked?.car === cab) this.parked = undefined; }); }
      }
      return;
    }
    if (!job.people.has(s)) return;
    const first = s === this.plan?.steps[0];
    if (first) this.pack = makeProp(this.trim ? 'goldPack' : 'pack');
    this.d.eco.cue('pickup');
    this.eased.strap(this.pack, !!w);
    if (!w) return;
    this.who = undefined;
    const give = job.deals.has(s), item = this.item;
    this.cast.detain(w.a);
    this.handovers.meet(w.a, (close) => this.exchange(w.a, s, give, item, stars, close), w.mood === 'meet' ? w.go : undefined);
  }
  private eased = new CourierEase();
  private handovers = new Handovers(() => this.d.here());
  private exchange(a: Actor, s: Step, give: boolean, item: PropKind, stars: number, close: boolean) {
    const here = this.d.here(), there = where(a);
    a.stop(); a.face(here);
    a.play('idle');
    if (close) a.play(this.anim(a, give ? 'receive' : 'handoff', 'interact'));
    if (close && !this.P.vehicle && dist(here, there) < 10) {
      this.P.character?.oneShot?.(give ? 'handoff' : 'receive', { seconds: 0.9 });
      if (dist(here, there) > 1.6) this.P.focusCamera?.({ x: a.position.x, y: a.position.y + 1.4, z: a.position.z }, { seconds: 0.8 });
    }
    if (close) {
      this.dropProp();
      const chest = (q: { x: number; y: number; z: number }) => new THREE.Vector3(q.x, q.y + 0.95, q.z), m = makeProp(item);
      this.flying = { m, from: chest(give ? this.P.position : a.position), to: () => (give ? a.position : this.P.position), t: 0 };
      m.position.copy(this.flying.from);
      this.d.ctx.scene.add(m);
      this.eased.fly(this.flying);
    }
    this.eased.arrived(close);
    this.cast.pass(a, give, close);
    const g = this.d.ground(there);
    this.burst?.(g.x, g.y, g.z);
    const bid = s.site?.buildingId, b = bid ? this.d.ctx.geo.buildings.get(bid) : undefined;
    const door = b && give ? this.d.sites.entrances(b).map((e) => e.at).sort((x, y) => dist(x, there) - dist(y, there))[0] : undefined;
    const away = door && dist(door, there) < 60 ? door : this.d.sites.nearby(there, 18, 35, yawTo(here, there) + 0.8);
    const bye: Anim = !give ? 'idle' : stars >= 4 ? 'cheer' : stars <= 2 ? this.anim(a, 'shake_head', 'idle') : this.anim(a, 'nod', 'wave');
    if (!this.cast.served(a, s, give, away, bye)) this.leaving.push({ a: a, t: 0, away, gone: false, hold: give ? 2.4 : 1.6, bye });
  }
  burst?: (x: number, y: number, z: number) => void;


  private parked?: { car: Vehicle; left: number };

  private goOn(l: Leaving, dt: number) {
    if (gigHeld(l.a)) return true;
    l.t += dt;
    if (l.t >= 0.9 && l.t - dt < 0.9) l.a.play(l.bye);
    if (!l.gone && l.t > l.hold) {
      l.gone = true; l.a.play('idle');
      void l.a.walkTo(l.away, { speed: 1.6 }).then(() => { l.done = true; l.hold = l.t + 4; });
    }
    if (l.done && l.t > l.hold) {
      l.done = false;
      l.away = this.d.sites.nearby(where(l.a), 25, 45, yawTo(this.d.here(), where(l.a)));
      void l.a.walkTo(l.away, { speed: 1.5 }).then(() => { l.done = true; l.hold = l.t + 6; });
    }
    if (l.t > 4 && !this.seen(l.a, 8)) { l.a.remove(); return false; }
    return true;
  }

  carry(dt: number) {
    this.eased.before();
    this.draw(dt);
    this.eased.fly(this.flying);
    this.eased.after(dt, this.pack);
  }

  draw(dt: number) {
    const f = this.flying;
    if (f) {
      f.t += dt;
      const to = f.to(), k = Math.min(1, f.t / 0.5);
      if (f.t > 0.75 || this.d.indoors()) this.dropProp();
      else {
        f.m.position.set(f.from.x + (to.x - f.from.x) * k, f.from.y + (to.y + 0.95 - f.from.y) * k + Math.sin(k * Math.PI) * 0.15, f.from.z + (to.z - f.from.z) * k);
        f.m.rotation.y = f.t;
      }
    }
    const m = this.pack;
    if (!m) return;
    if (this.job) wearTrays(m, this.d.ctx.scene, this.job);
    const P = this.P, v = P.vehicle, body = P.character?.object;
    if (packOnClimb(m, P)) return;
    if (v && twoWheels(v)) {
      if (wearOnRide(m, v)) return;
      if (m.parent !== v.object) v.object.add(m);
      m.position.set(0, (v.seat?.y ?? 0.95) + 0.16, (v.seat?.z ?? 0.15) + 0.58);
      m.rotation.set(0, 0, 0); m.scale.setScalar(0.8);
    } else if (!v && body) {
      if (m.parent !== body) body.add(m);
      const sp = Math.min(7.5, Math.hypot(P.velocity.x, P.velocity.z)), k = (P.character.height || 1.75) / 1.78;
      this.lean += (sp * 0.035 - this.lean) * Math.min(1, dt * 8);
      this.bob += dt * sp * 2.6;
      const up = 0.24 * k, back = 0.18 * k, c = Math.cos(this.lean), s = Math.sin(this.lean);
      m.position.set(0, 0.95 * k + up * c + back * s + Math.abs(Math.sin(this.bob)) * 0.015 * Math.min(1, sp / 4), back * c - up * s);
      m.rotation.set(this.lean * -1, 0, 0);
      m.scale.setScalar(0.78 * k); settlePack(m, dt);
    } else m.removeFromParent();
  }
  private bob = 0;
  private lean = 0;
  private dropProp() { this.flying?.m.removeFromParent(); this.flying = undefined; }

  sendOff(c: Contact, anim: Anim, hold = 2.2) {
    const S = this.d.ctx.services;
    if (!S.pedestrians?.spawnActor) return false;
    if (bidGreeter(this.d.ctx, { ...c, appearance: personLook(c.appearance, { name: c.name }, S.characters) }, anim, hold)) return true;
    const a = this.spawn({ ...c, anim, yaw: yawTo(c.at, this.d.here()) });
    if (!a) return false;
    a.face(this.d.here());
    this.leaving.push({ a, t: 0, away: this.d.sites.nearby(c.at, 18, 35, yawTo(this.d.here(), c.at) + 1), gone: false, hold, bye: anim });
    return true;
  }

  end() {
    this.boarded = undefined;
    this.release(); this.cast.end();
    unstrap(this.pack); this.pack?.removeFromParent(); this.pack = undefined;
    this.job = this.plan = this.step = this.deal = this.pick = undefined; this.linger = 0;
    this.eased.takeOff();
  }
}
