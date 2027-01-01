import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { driveAway } from '../../../traffic/peaceful-chase/block.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import { keepWalking } from '../../../pedestrians/people-pop/onward.ts';
import type { SpawnOpts, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { letOut } from '../../bugseat/dropoff.ts';
import { dist } from '../../graph.ts';
import type { PackHost, Session } from '../../packs.ts';
import { Person, type Trip } from '../../packs/roadtrips/trip.ts';
import { enrolled, held as seized } from '../../play-real/jobs/enrol.ts';
import { tripBoard, tripPerson } from '../../play-real/jobs/trips.ts';
import type { Role } from '../../play-real/api.ts';
import type { Sites } from '../../sites.ts';
import type { Area, Clearing, QuestSet, QuestWorld, Soon } from '../api.ts';
import { adoptPerson, type Adopted } from '../hooks.ts';
import { questWorld } from '../index.ts';
import { castLook, driverOf, fitsLook, seedOf, shownLook } from '../persona.ts';
import { tripLook } from './persona.ts';

const xz = (o: { position: { x: number; z: number } }): XZ => [o.position.x, o.position.z];
const yawTo = (a: XZ, b: XZ) => Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]));
const safe = <T>(f: () => T, or: T): T => { try { return f(); } catch (e) { console.warn('[trips]', e); return or; } };

const GRACE = 4;

export interface Farewell { won?: boolean;   to?: XZ;   stay?: boolean; pose?: Anim;   wait?: number;   hold?: boolean }

export interface Want {
  look: Appearance; at: XZ; yaw: number; anim?: Anim;
  rider?: boolean;
  walkUp?: boolean;
}

export interface CarWant {
  kind: VehicleKind; at: XZ; yaw: number; opts?: SpawnOpts;
  anywhere?(v: Vehicle): boolean;
}

export interface Departure { tick(dt: number, age: number): void; stop(): void;   stay?: number }

abstract class Member {
  id: string; who: string; set: QuestSet; lot: Lot;
  resting = false; kept = false; age = 0; hidden = 0; over = false;
  constructor(lot: Lot, set: QuestSet, id: string, who: string) { this.lot = lot; this.set = set; this.id = id; this.who = who; lot.all.add(this); }
  abstract get at(): XZ;
  abstract get alive(): boolean;
  abstract rest(won: boolean): void;
  abstract idle(dt: number): void;
  abstract drop(): void;
  get me(): XZ { const p = this.lot.ctx.services.player?.position; return p ? [p.x, p.z] : [0, 0]; }
  get far() { return dist(this.at, this.me); }
  unseenFor(dt: number, r: number, grace: number, near: number) {
    this.hidden = this.lot.w.seen(this.at, r) ? 0 : this.hidden + dt;
    const far = this.far;
    return far > 420 || (this.age > grace && far > near && this.hidden > 0.8);
  }
  unpark() {}
  end() { if (this.set.get(this.id) === this) this.set.release(this.id, 'now'); else this.drop(); }
}

export class Folk extends Member {
  f: Person; look: Appearance; post: XZ;
  out: Adopted | null = null;
  bye: Farewell = {};
  trip: Trip | null = null;
  first = false;
  private phase: 'out' | 'wave' | 'walk' | 'stay' | 'crowd' = 'walk';
  private t = 0;
  private exit: ((dt: number) => void) | null = null;

  constructor(lot: Lot, set: QuestSet, id: string, who: string, a: Actor, w: Want) {
    super(lot, set, id, who);
    this.f = new Person(a); this.look = w.look; this.post = w.at;
    folk.set(this.f, this);
  }
  get a() { return this.f.a; }
  get at(): XZ { return this.out ? xz(this.out.ped) : this.f.p; }
  get alive() { return !this.over && (this.out ? (this.out.ped as { alive?: boolean }).alive !== false : this.a.state !== 'removed'); }

  fits(w: Want) {
    if (!this.alive || seized(this.a) || enrolled(this.a)?.released) return false;
    if (w.look.gender && !fitsLook({ gender: this.a.gender ?? this.look.gender }, castLook(w.look, {}, this.lot.ctx.services.characters))) return false;
    const p = this.at, d = dist(p, w.at), seen = this.lot.w.seen(p, 1);
    if (w.rider) return !seen || d < 15 || (!!this.a.vehicle && this.a.vehicle === this.lot.ctx.services.player?.vehicle);
    if (!seen && !this.lot.w.seen(w.at, 1)) return true;
    return !this.a.vehicle && d < 25;
  }

  take(w: Want) {
    if (this.out) {
      const a = this.out.release(); this.out = null;
      if (!a) return false;
      if (a !== this.a) { this.f.gone = true; this.f = new Person(a); folk.set(this.f, this); }
    }
    const f = this.f, a = f.a;
    this.resting = this.kept = false; this.exit = null; this.bye = {}; this.post = w.at; this.trip = null;
    f.gone = false; f.seated = null; f.boarding = -1;
    tripBoard(f);
    const p = f.p, anim = w.anim ?? 'idle';
    if (w.rider) { if (!a.vehicle) { a.stop(); a.play(anim); } return true; }
    const d = dist(p, w.at);
    if (d > 1.5 && a.teleport && !this.lot.w.seen(p, 1) && !this.lot.w.seen(w.at, 1)) { a.teleport(w.at, w.yaw); a.stop(); a.play(anim); }
    else if (d > 1.5) {
      a.play('idle');
      f.walk(w.at, () => { a.face([w.at[0] - Math.sin(w.yaw), w.at[1] - Math.cos(w.yaw)]); a.play(anim); }, d > 8 ? 3 : 1.6);
    } else { a.stop(); a.face([w.at[0] - Math.sin(w.yaw), w.at[1] - Math.cos(w.yaw)]); a.play(anim); }
    return true;
  }

  join(t: Trip) {
    this.trip = t;
    t.people.push(this.f);
    this.first = t.people[0] === this.f;
    const ctx = this.lot.ctx, had = enrolled(this.a);
    this.look = shownLook(this.a, this.look, {}, ctx.services.characters);
    if (!had) {
      tripPerson(t, this.f, this.look);
      const p = enrolled(this.a);
      if (p) p.opts.touchable = () => this.touchable();
      return;
    }
    const kind: string = t.s.activity?.kind ?? '';
    const role: Role = this.first ? (kind === 'driving_school' ? 'host' : 'client') : 'extra';
    const who = this.first ? (t.talk as unknown as { who?: string }).who : undefined;
    safe(() => ctx.services.real?.person(this.a, { role, activity: t.s.activity ?? null, touchable: () => this.touchable(), ...(who ? { name: who } : {}) }), null);
  }
  private touchable() {
    const f = this.f, t = this.trip as (Trip & { phase?: string }) | null;
    if (f.gone || f.seated || f.boarding >= 0 || f.a.vehicle) return false;
    return !(this.first && t?.s.live && t.phase === 'board');
  }

  rest(won: boolean) {
    if (this.resting) return;
    const f = this.f, a = f.a, ctx = this.lot.ctx;
    this.resting = true; this.age = this.hidden = this.t = 0; this.exit = null;
    if (this.bye.won === undefined) this.bye = { ...this.bye, won };
    tripBoard(f);
    const v = f.seated ?? a.vehicle ?? null;
    f.seated = null; f.boarding = -1;
    if (v && a.vehicle) {
      this.phase = 'out';
      if (this.far < 40) ctx.services.audio?.play('car_door', { volume: 0.7 });
      this.exit = letOut(a, hold);
      return;
    }
    if (this.bye.stay) { this.phase = 'stay'; if (a.state !== 'walk') { a.stop(); a.play(this.bye.pose ?? 'idle'); } return; }
    if (this.bye.wait) this.wave(); else this.walk();
  }
  override unpark() { if (this.resting && this.phase === 'stay') { this.bye = {}; this.age = 0; this.walk(); } }
  private wave() {
    const a = this.a, won = !!this.bye.won;
    this.phase = 'wave'; this.t = 0;
    if (this.bye.hold) return;
    a.stop(); a.face(this.me);
    a.play(won ? 'wave' : 'idle');
    if (!won) a.play('shrug', 1.6);
  }
  private walk() {
    const a = this.a;
    this.phase = 'walk'; this.t = 0;
    a.play('idle');
    if (!this.bye.to) {
      const out = safe(() => adoptPerson(this.lot.ctx, a), null);
      if (out) { this.out = out; this.phase = 'crowd'; this.f.gone = true; return; }
    }
    const p = this.f.p, sites = this.lot.sites;
    const to = this.bye.to ?? sites?.nearby?.(p, 25, 45, yawTo(this.me, p)) ?? [p[0] + 30, p[1]];
    void Promise.resolve(a.walkTo(to, { speed: 1.5 })).catch(() => false);
  }

  idle(dt: number) {
    if (!this.resting || !this.alive) return;
    if (this.kept && this.set.held && this.phase !== 'out') return;
    this.age += dt; this.t += dt;
    const a = this.a;
    switch (this.phase) {
      case 'stay': if (this.far > 420) this.end(); return;
      case 'out':
        this.exit?.(dt);
        if (a.vehicle && this.t < 6) return;
        if (a.vehicle) void a.exit?.({ instant: true });
        this.exit = null;
        if (this.bye.wait) this.wave(); else this.walk();
        return;
      case 'wave':
        if (this.t > (this.bye.wait ?? 0)) this.walk();
        return;
      case 'walk':
        if (this.t > 1.5 && !seized(a)) keepWalking(a, dt, this.me, 1.5, this.lot.sites?.nearby ? this.lot.sites : null);
        if (!seized(a) && this.unseenFor(dt, 1, GRACE, 12)) this.end();
        return;
      case 'crowd':
        if (this.unseenFor(dt, 1, GRACE, 12)) this.end();
        return;
      default: { const never: never = this.phase; void never; }
    }
  }
  drop() {
    if (this.over) return;
    this.over = true; this.lot.all.delete(this);
    this.f.gone = true; this.f.seated = null;
    if (!this.out && this.a.state !== 'removed') this.a.remove();
  }
}

function hold(v: Vehicle) {
  const b = v.body;
  if (b?.isValid() && b.isDynamic()) b.setLinvel({ x: 0, y: Math.min(0, b.linvel().y), z: 0 }, true);
}

export class Car extends Member {
  v: Vehicle; kind: VehicleKind;
  leave: Departure | null = null;
  private driving = false; private retry = 0;

  constructor(lot: Lot, set: QuestSet, id: string, who: string, v: Vehicle, kind: VehicleKind) { super(lot, set, id, who); this.v = v; this.kind = kind; cars.set(v, this); }
  get at() { return xz(this.v); }
  get alive() { const vs = this.lot.ctx.services.vehicles; return !this.over && !!vs?.all.includes(this.v) && this.v.driver !== 'player' && this.v.owner === 'activities'; }

  fits(w: CarWant) {
    if (!this.alive || this.kind !== w.kind) return false;
    const st = this.lot.ctx.services.vehicles.status?.(this.v);
    if (st && (!st.drivable || st.flipped)) return false;
    if (w.anywhere) return w.anywhere(this.v);
    return dist(this.at, w.at) < 2 || (!this.lot.w.seen(this.at, 3) && !this.lot.w.seen(w.at, 3));
  }
  take(w: CarWant) {
    const S = this.lot.ctx.services, v = this.v;
    this.halt();
    this.resting = this.kept = false;
    safe(() => S.traffic?.release(v), undefined);
    if (v.health < 100) S.vehicles.repair?.(v);
    v.driver = 'ai'; v.setKinematic(true); v.indicator = null;
    driverOf(S.characters, v, { seed: seedOf(this.who), outfit: 'casual', backpack: false });
    if (!w.anywhere) v.place(w.at[0], ground(this.lot.ctx, w.at), w.at[1], w.yaw, 0);
    return true;
  }
  private halt() { const l = this.leave; this.leave = null; this.driving = false; if (l) safe(() => l.stop(), undefined); }

  rest() {
    if (this.resting) return;
    this.resting = true; this.age = this.hidden = this.retry = 0;
    if (this.leave) return;
    this.v.indicator = null;
    this.go();
  }
  private go() {
    const T = this.lot.ctx.services.traffic, v = this.v;
    this.retry = 3;
    if (!T) return;
    this.driving = safe(() => !!T.cruise?.(v), false);
    if (!this.driving && T.flee && T.driver) {
      const p = this.at, from: XZ = [p[0] + Math.sin(v.yaw) * 60, p[1] + Math.cos(v.yaw) * 60];
      this.driving = safe(() => { driveAway(T, v, () => from, { speed: 12, evasion: 0.2 }); return !!T.driver!(v); }, false);
    }
    if (!this.driving) { if (v.kinematic) v.place(v.position.x, v.position.y, v.position.z, v.yaw, 0); else v.control(0, 0, 1); v.indicator = 'hazard'; }
  }
  idle(dt: number) {
    if (!this.resting || !this.alive) return;
    if (this.kept && this.set.held) { this.leave?.tick(dt, this.age); return; }
    this.age += dt;
    const T = this.lot.ctx.services.traffic;
    if (this.leave) this.leave.tick(dt, this.age);
    else if ((this.retry -= dt) <= 0) {
      this.retry = 3;
      if (T?.info && !T.info(this.v) && !T.driver?.(this.v)) { this.v.indicator = null; this.go(); }
    }
    if (this.unseenFor(dt, 3, GRACE + (this.leave?.stay ?? 0), 30)) this.end();
  }
  drop() {
    if (this.over) return;
    const S = this.lot.ctx.services;
    this.halt();
    this.over = true; this.lot.all.delete(this);
    if (S.vehicles?.all.includes(this.v) && this.v.driver !== 'player') { safe(() => S.traffic?.release(this.v), undefined); S.vehicles.remove(this.v); }
  }
}

const folk = new WeakMap<Person, Folk>(), cars = new WeakMap<Vehicle, Car>();
const folkOf = (f: Person | null | undefined) => (f ? folk.get(f) : undefined);
const carOf = (v: Vehicle) => cars.get(v);

function ground(ctx: Ctx, p: XZ, y?: number) {
  const g = ctx.services.world?.groundY(p[0], p[1], y);
  return g !== undefined && Number.isFinite(g) ? g : ctx.geo?.height(p[0], p[1]) ?? 0;
}

interface Lot { ctx: Ctx; w: QuestWorld; sites: Sites | null; all: Set<Member>; n: number }
const lots = new WeakMap<object, Lot>();
function lotOf(ctx: Ctx, sites?: Sites): Lot {
  let l = lots.get(ctx);
  if (!l) lots.set(ctx, (l = { ctx, w: questWorld(ctx), sites: null, all: new Set(), n: 0 }));
  if (sites) l.sites = sites;
  return l;
}

interface Ground { path: XZ[]; area: Area }

function bind<M extends Member>(set: QuestSet, id: string, size: number, make: () => M | null, again: (m: M) => boolean) {
  return set.keep<M | null>(id, {
    size, after: 'stay', blocks: false, real: false, at: (m) => m!.at,
    build: () => { const m = make(); if (m) { m.set = set; m.id = id; } return m; },
    alive: (m) => !!m && m.alive && m.set === set && m.id === id,
    reuse: (m) => again(m!),
    rest: (m, won) => m!.rest(won),
    idle: (m, dt) => m!.idle(dt),
    drop: (m) => { if (m && m.set === set && m.id === id) m.drop(); },
  });
}

export class TripWorld {
  readonly ctx: Ctx; readonly w: QuestWorld; readonly set: QuestSet;
  private lot: Lot;
  private ground: Ground;
  private waits = new Map<string, Soon<Member | null>>();
  private sides = new Map<string, QuestSet>();
  closed = false;
  travelling = false;

  constructor(ctx: Ctx, key: string, layout: string, at: XZ, cover: readonly XZ[] = [], sites?: Sites, into?: QuestSet) {
    this.ctx = ctx; this.lot = lotOf(ctx, sites); this.w = this.lot.w;
    for (const m of this.lot.all) if (!m.alive) this.lot.all.delete(m);
    this.set = into ?? this.w.take({ key, layout, area: { at, r: 12 }, indoor: false });
    if (!into) for (const m of this.lot.all) if (m.set === this.set && m.resting) m.kept = true;
    this.ground = (this.set.data.ground as Ground | undefined) ?? { path: [], area: { path: [], r: 20 } };
    this.ground.area = { path: this.ground.path, r: 20 };
    this.set.data.ground = this.ground;
    this.spread([at, ...cover]);
    if (!into) this.w.take({ key, layout, area: this.ground.area, indoor: false });
  }
  private spread(pts: readonly XZ[]) { this.ground.path.length = 0; this.ground.path.push(...pts); }

  seen(p: XZ, r = 2) { return this.w.seen(p, r); }

  private spare<M extends Member>(kind: abstract new (...a: any[]) => M, who: string, ok: (m: M) => boolean): M | undefined {
    for (const m of this.lot.all) if (m instanceof kind && m.who === who && m.resting && m.alive && ok(m)) return m;
    return undefined;
  }

  private claim<M extends Member>(kind: abstract new (...a: any[]) => M, id: string, who: string, size: number, fits: (m: M) => boolean, take: (m: M) => boolean, make: () => M | null): M | null {
    const old = this.set.get<M>(id);
    if (old && !old.resting) return old;
    if (old && !(old.who === who && fits(old))) this.aside(old);
    return bind<M>(this.set, id, size, () => {
      const m = this.spare(kind, who, fits);
      if (m) {
        const from = m.set, was = m.id;
        m.set = this.set; m.id = id;
        from.release(was, 'now');
        if (take(m)) return m;
        m.drop();
      }
      return make();
    }, take);
  }
  left(who: string) { for (const m of this.lot.all) if (m.who === who && m.resting && m.alive) return true; return false; }
  expect(id: string, who: string, w: Want, pose: Anim = 'idle') {
    const m = this.person(id, who, w);
    if (m) this.dismiss(m.f, { stay: true, pose });
    return m;
  }
  dismissOthers(keep: Set<string>) { for (const m of this.lot.all) if (m.set === this.set && m.resting && !keep.has(m.who)) { m.unpark(); m.who = ''; } }

  private aside(m: Member) {
    const id = `~${++this.lot.n}`, was = m.id;
    m.id = id;
    this.set.release(was, 'now');
    bind(this.set, id, 2, () => m, () => true);
    m.unpark();
    this.set.release(id, 'stay');
    m.who = '';
  }

  private stamped(who: string, w: Want): Want { return { ...w, look: tripLook(this.ctx.services.characters, who, w.look, w.rider) }; }
  person(id: string, who: string, asked: Want): Folk | null {
    const w = this.stamped(who, asked);
    const wait = this.waits.get(id);
    if (wait) { this.waits.delete(id); return wait.now() as Folk | null; }
    return this.claim(Folk, id, who, 1, (m) => m.fits(w), (m) => m.take(w), () => this.makeFolk(id, who, w));
  }
  private makeFolk(id: string, who: string, w: Want) {
    const unseen = !!w.walkUp && this.w.seen(w.at, 1), look = castLook(w.look, {}, this.ctx.services.characters);
    const a = safe(() => this.ctx.services.pedestrians?.spawnActor?.(w.at, w.yaw, { appearance: look, gender: look.gender, role: look.role, anim: w.anim ?? 'idle', indoor: false, greet: false, invulnerable: true, crime: false, ...(unseen ? { unseen: true } : {}) }) ?? null, null);
    if (!a) return null;
    return new Folk(this.lot, this.set, id, who, a, w);
  }
  personSoon(id: string, who: string, asked: Want) {
    const w = this.stamped(who, asked);
    if (this.travelling && this.left(who) && !this.spare(Folk, who, (m) => m.fits(w))) { this.held.push(() => this.personSoon(id, who, w)); return; }
    const old = this.set.get<Folk>(id);
    if (old?.resting && !old.fits(w)) this.aside(old);
    this.soon(id, w.at, 1, () => this.claim(Folk, id, who, 1, (m) => m.fits(w), (m) => m.take(w), () => this.makeFolk(id, who, w)),
      !!this.spare(Folk, who, (m) => m.fits(w)));
  }

  canMeet(who: string, asked: Want) { const w = this.stamped(who, asked); return !!this.spare(Folk, who, (m) => m.fits(w)); }
  canTake(who: string, w: CarWant) { return !!this.spare(Car, who, (m) => m.fits(w)); }
  car(id: string, who: string, w: CarWant): Car | null {
    const wait = this.waits.get(id);
    if (wait) { this.waits.delete(id); return wait.now() as Car | null; }
    return this.claimCar(id, who, w);
  }
  private claimCar(id: string, who: string, w: CarWant) {
    return this.claim(Car, id, who, 3, (m) => m.fits(w), (m) => m.take(w), () => {
      const v = safe(() => this.ctx.services.vehicles?.spawn(w.kind, w.at[0], w.at[1], w.yaw, { owner: 'activities', ...w.opts }) ?? null, null);
      if (v && w.opts?.driver === 'ai') driverOf(this.ctx.services.characters, v, { seed: seedOf(who), outfit: 'casual', backpack: false });
      return v ? new Car(this.lot, this.set, id, who, v, w.kind) : null;
    });
  }
  carSoon(id: string, who: string, w: CarWant) {
    if (this.travelling && this.left(who) && !this.spare(Car, who, (m) => m.fits(w))) { this.held.push(() => this.carSoon(id, who, w)); return; }
    const old = this.set.get<Car>(id);
    if (old?.resting && !old.fits(w)) this.aside(old);
    this.soon(id, w.at, 3, () => this.claimCar(id, who, w), !!this.spare(Car, who, (m) => m.fits(w)));
  }
  pending(id: string) { const q = this.waits.get(id); return !!q && q.it === undefined; }
  forget(id: string) { const q = this.waits.get(id) as (Soon<Member | null> & { off?: () => void }) | undefined; q?.off?.(); this.waits.delete(id); }

  private soon(id: string, at: XZ, size: number, make: () => Member | null, now: boolean) {
    if (now || this.set.get(id) || !this.w.seen(at, size)) { make(); return; }
    let it: Member | null | undefined, off = false;
    const go = () => { if (it === undefined && !off && this.set.held) it = make(); return it ?? null; };
    const cancel = this.w.unseen(at, go, size);
    const q = { get it() { return it; }, now: () => { cancel(); return go(); }, off: () => { off = true; cancel(); } };
    this.waits.set(id, q);
  }
  private held: (() => void)[] = [];
  arrive() { this.travelling = false; for (const f of this.held.splice(0)) f(); }
  settled() { for (const m of this.lot.all) if (m.set === this.set) m.kept = false; }

  dismiss(f: Person | null, bye: Farewell = {}) {
    const m = folkOf(f);
    if (!m || m.resting || m.over) return;
    m.bye = bye;
    m.set.release(m.id);
  }
  part(f: Person | null, bye: Farewell) { const m = folkOf(f); if (m && !m.resting) m.bye = bye; }
  sendOff(v: Vehicle, leave?: Departure) {
    const m = carOf(v);
    if (!m || m.resting || m.over) return;
    m.leave = leave ?? null;
    m.set.release(m.id);
  }

  clear(c: Clearing, area: Area) { this.set.clear(c, area); }
  clearFor(name: string, c: Clearing, area: Area) {
    if (this.sides.has(name)) return;
    const at = 'at' in area ? area.at : area.path[0];
    const s = this.w.take({ key: `${this.set.key}:${name}`, area: { at, r: 0 }, indoor: false });
    s.clear({ ...c, stay: false }, area);
    this.sides.set(name, s);
  }
  lift(name: string) { this.sides.get(name)?.done(); this.sides.delete(name); }

  close(t?: Trip) {
    if (this.closed) return;
    this.closed = true; this.settled();
    for (const id of [...this.waits.keys()]) this.forget(id);
    for (const n of [...this.sides.keys()]) this.lift(n);
    if (t) t.people = t.people.filter((f) => !folk.has(f));
    const left: XZ[] = [];
    for (const m of this.lot.all) if (m.set === this.set && m.alive) {
      left.push(m.at);
      if (m.resting && this.set.held) bind(this.set, m.id, 2, () => m, () => true);
    }
    if (left.length) this.spread(left);
  }
}

export function makeRoom(ctx: Ctx, p: XZ, r: number) {
  const vs = ctx.services.vehicles;
  for (const v of vs?.near(p[0], p[1], r) ?? []) if (v.driver !== 'player' && (v.owner === 'vehicles' || v.owner === 'traffic')) vs.remove(v);
}

const bound = new WeakMap<object, TripWorld>();
export function staged(ctx: Ctx | undefined, make: (ctx: Ctx, h: PackHost, ahead?: boolean) => TripWorld) {
  let tw: TripWorld | null = null;
  return {
    stage(_w: QuestWorld, h: PackHost, ahead: boolean) { if (ctx ?? h?.ctx) tw = make(h?.ctx ?? ctx!, h, ahead); },
    open(s: Session) {
      const got = tw && !tw.closed && tw.set.held ? tw : make(s.ctx, s);
      got.arrive();
      tw = got; bound.set(s, got);
      return got;
    },
  };
}
export const worldOf = (s: object) => bound.get(s);
export const attach = (s: object, tw: TripWorld) => { bound.set(s, tw); return tw; };

export function fitting(ctx: Ctx, key: string, v: Vehicle, make: () => THREE.Object3D) {
  const w = questWorld(ctx), vs = ctx.services.vehicles;
  type Fit = { v: Vehicle; o: THREE.Object3D };
  const name = `${key}:${v.id}`;
  const at: [number, number] = [v.position.x, v.position.z], area = { at, r: 0 };
  const set = w.take({ key: name, layout: key, area, indoor: false });
  area.r = 1;
  const fit = set.keep<Fit>('fit', {
    after: 'stay', blocks: false, real: false, size: 1, at: (f) => xz(f.v),
    build: () => { const o = make(); v.object.add(o); return { v, o }; },
    alive: (f) => vs.all.includes(f.v) && f.o.parent === f.v.object,
    reuse: () => true,
    idle: (f) => { at[0] = f.v.position.x; at[1] = f.v.position.z; },
    drop: (f) => f.o.removeFromParent(),
  });
  return fit.o;
}

export function reserveStart(ctx: Ctx | undefined, activity: string, at: XZ, r = 8) {
  const w = ctx?.services?.questWorld;
  if (!w) return;
  w.fixture({ key: `trips:${activity}:start`, activity, area: { at, r }, layout: `${Math.round(at[0])},${Math.round(at[1])}`, stage: (set) => set.clear({ parked: true }, { at, r }) });
}

