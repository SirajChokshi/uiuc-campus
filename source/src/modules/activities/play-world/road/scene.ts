import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { depart, driveOff, yieldTo } from '../../nplay/exeunt.ts';
import { spare } from '../../nrace/spared.ts';
import type { PackHost } from '../../packs.ts';
import { fwd, type Rng } from '../../packs/encounters/layout.ts';
import type { Outcome } from '../../packs/encounters/pacing.ts';
import { groundAt, inSight, xz, type Person, type Rover, type Stage } from '../../packs/encounters/stage.ts';
import { wayHome } from '../../play-fix/road/fixes.ts';
import { dropProp } from '../../play-real/sweep/encounters.ts';
import { looseOf } from '../../play-real/traffic/loose.ts';
import type { After, Area, Clearing, QuestSet, QuestWorld, SetOpts } from '../api.ts';
import { gap } from '../area.ts';
import { adoptCar } from '../hooks.ts';
import { questWorld } from '../index.ts';
import { UNLOAD } from '../world.ts';
import { stampStage } from '../encounters/persona.ts';
import { driverOf, seedOf } from '../persona.ts';

export const inWorld = (ctx: Ctx | undefined) => !!ctx?.services?.questWorld;

export function noticed(host: PackHost, p: XZ, r = 2, far = 260) {
  const cam = host.ctx.camera;
  if (!cam?.isPerspectiveCamera) return questWorld(host.ctx).seen(p, r);
  return inSight(host, { x: p[0], y: groundAt(host.ctx, p[0], p[1]), z: p[1] }, far, r);
}

export const placeKey = (kind: string, p: XZ) => `road:${kind}:${Math.round(p[0] / 10)},${Math.round(p[1] / 10)}`;

interface Body {
  id: string;
  it: object;
  at(): XZ;
  size: number;
  alive(): boolean;
  drop(): void;
  leaves: boolean;
  linger: number;
  hidden: number;
  tick?(dt: number): void;
}

const byStage = new WeakMap<Stage, Scene>();
const all = new WeakMap<object, Set<Scene>>();
const scenesOf = (sites: object) => { let s = all.get(sites); if (!s) all.set(sites, (s = new Set())); return s; };

export class Scene {
  readonly st: Stage;
  readonly kind: string;
  readonly opts: SetOpts;
  readonly w: QuestWorld;
  set: QuestSet;
  rng: Rng;
  memo: Record<string, any> = {};
  live = true;
  again = false;
  resumed = false;
  early = false;
  spot: XZ = [0, 0];
  rest: (how: Outcome) => void = () => {};
  closed: () => void = () => {};
  private bodies = new Map<string, Body>();
  private age = 0;
  private look = 0;
  private driver: Body | null = null;
  private follows = false;
  private zones: [Clearing, Area][] = [];

  constructor(st: Stage, kind: string, opts: SetOpts, rng: Rng) {
    this.st = st; this.kind = kind; this.rng = rng;
    stampStage(st, kind === 'lift' ? 'passenger' : kind === 'stranded' ? 'driver' : 'stranger');
    this.w = questWorld(st.ctx);
    let key = opts.key;
    for (let n = 2; this.w.find(key); n++) key = `${opts.key}#${n}`;
    this.opts = { ...opts, key, own: true };
    this.set = this.w.take(this.opts);
    this.set.data.scene = this;
    byStage.set(st, this);
    know(st.host);
    scenesOf(st.host.sites).add(this);
  }

  static of(st: Stage) { return byStage.get(st); }
  static waiting(sites: object) { return [...(all.get(sites) ?? [])].find((s) => s.early && !s.live && s.stands); }
  static resting(sites: object, kind: string) { return [...(all.get(sites) ?? [])].filter((s) => s.kind === kind && !s.live && s.again && s.stands); }

  get stands() { return !this.st.gone && this.w.find(this.opts.key) === this.set; }
  get host() { return this.st.host; }
  has(id: string) { const b = this.bodies.get(id); return !!b && b.alive(); }
  get<T>(id: string): T | undefined { const b = this.bodies.get(id); return b && b.alive() ? (b.it as T) : undefined; }

  hold() {
    if (this.set.held) return;
    this.set = this.w.take(this.opts);
    this.set.data.scene = this;
    for (const b of this.bodies.values()) this.enlist(b);
    for (const [c, a] of this.zones) this.set.clear(c, a);
  }

  reserve(c: Clearing, a: Area) {
    const z: Clearing = { ...c, stay: true };
    if (!this.zones.some((q) => JSON.stringify(q) === JSON.stringify([z, a]))) this.zones.push([z, a]);
    this.hold();
    this.set.clear(z, a);
  }

  private enlist(b: Body) {
    const after: After = 'stay';
    this.set.keep(b.id, {
      build: () => b.it, drop: () => this.forget(b), at: () => b.at(), size: b.size, after, blocks: false,
      reuse: (it) => it === b.it,
      idle: (_it, dt) => { if (this.driver === b || !this.driver || !this.bodies.has(this.driver.id)) { this.driver = b; this.idle(dt); } },
    });
  }

  private add(b: Omit<Body, 'leaves' | 'linger' | 'hidden'>) {
    const body: Body = { ...b, leaves: false, linger: 0, hidden: 0 };
    this.bodies.set(b.id, body);
    this.hold();
    this.enlist(body);
    return body;
  }

  private forget(b: Body) {
    if (this.bodies.get(b.id) !== b) return;
    this.bodies.delete(b.id);
    if (b.alive()) b.drop();
    if (this.driver === b) this.driver = null;
    if (!this.live && !this.bodies.size) this.close();
  }

  car(id: string, v: Vehicle) {
    const S = this.st.ctx.services;
    if (v.driver === 'ai') driverOf(S.characters, v, { seed: seedOf(`${id}:${v.id}`), outfit: 'casual', backpack: false });
    this.add({ id, it: v, at: () => xz(v), size: 3, alive: () => this.st.alive(v) && v.driver !== 'player',
      drop: () => { S.traffic?.release(v); this.st.removeCar(v); } });
    return v;
  }
  person(id: string, p: Person) {
    this.add({ id, it: p, at: () => p.pos, size: 1, alive: () => this.st.people.includes(p) && p.actor?.state !== 'removed', drop: () => this.st.drop(p) });
    return p;
  }
  prop<T extends THREE.Object3D>(id: string, o: T) {
    this.add({ id, it: o, at: () => [o.position.x, o.position.z], size: 1, alive: () => !!o.parent, drop: () => { dropProp(this.st, o); o.removeFromParent(); } });
    return o;
  }
  remove(id: string) {
    const b = this.bodies.get(id);
    if (!b) return;
    if (this.set.get(id) === b.it) this.set.release(id, 'now');
    this.forget(b);
  }
  unhook(id: string) { const b = this.bodies.get(id); if (!b) return; this.bodies.delete(id); if (this.driver === b) this.driver = null; this.set.release(id, 'now'); }
  leave(id: string, linger = 0) { const b = this.bodies.get(id); if (b) { b.leaves = true; b.linger = this.age + linger; b.hidden = 0; } }
  leaveAll(linger = 0) { for (const id of this.bodies.keys()) this.leave(id, linger); }
  tend(id: string, tick: ((dt: number) => void) | undefined) { const b = this.bodies.get(id); if (b) b.tick = tick; }

  shelve(spot: XZ) {
    this.live = false; this.again = true; this.early = true; this.spot = spot; this.age = 0;
    this.st.strike(true);
    this.set.done(false);
  }
  forgo() { this.early = false; this.again = false; this.leaveAll(); }
  get waited() { return this.age; }

  settle(how: Outcome) {
    if (!this.live) return;
    this.hold();
    this.live = false; this.age = 0; this.look = 0;
    this.st.strike(true);
    try { this.rest(how); } catch (e) { console.warn('[encounters]', e); this.leaveAll(); }
    for (const b of [...this.bodies.values()]) if (!b.alive()) this.forget(b);
    this.set.done(how === 'won');
    if (!this.bodies.size) this.close();
  }

  resume(rng: Rng) {
    this.live = true; this.again = false; this.resumed = true; this.early = false; this.rng = rng;
    this.st.strike(true);
    for (const b of this.bodies.values()) { b.leaves = false; b.hidden = 0; b.tick = undefined; }
    this.hold();
  }

  close() {
    if (this.st.gone) return;
    this.closed();
    scenesOf(this.st.host.sites).delete(this);
    byStage.delete(this.st);
    this.live = false; this.again = false;
    if (this.zones.length && this.w.find(this.opts.key) === this.set) { this.zones = []; this.set.done(false); this.w.take(this.opts); }
    for (const b of [...this.bodies.values()]) { this.bodies.delete(b.id); if (b.alive()) b.drop(); if (this.set.get(b.id) === b.it) this.set.release(b.id, 'now'); }
    this.set.done(false);
    for (const v of this.st.cars) this.st.ctx.services.traffic?.release(v);
    this.st.clear();
  }

  follow() { this.follows = true; }

  private idle(dt: number) {
    if (this.live || this.st.gone) return;
    this.age += dt;
    try {
      this.st.update(dt);
      for (const b of this.bodies.values()) b.tick?.(dt);
    } catch (e) { console.warn('[encounters]', e); this.close(); return; }
    if ((this.look -= dt) > 0) return;
    this.look = 0.4;
    const me = this.host.here;
    for (const b of [...this.bodies.values()]) {
      if (!b.alive()) { this.forget(b); continue; }
      if (!b.leaves) continue;
      const p = b.at(), d = dist(p, me);
      b.hidden = noticed(this.host, p, b.size, b.size > 2 ? 240 : 130) ? 0 : b.hidden + 0.4;
      if (this.age >= b.linger && b.hidden >= (d < 40 ? 8 : d < 100 ? 3 : 0.8)) this.remove(b.id);
    }
    if (this.follows && this.bodies.size && gap(this.set.area, me) > UNLOAD - 120) {
      const b = [...this.bodies.values()][0];
      (this.set as { area: Area }).area = { at: b.at(), r: 10 };
    }
  }


  walkOff(id: string, delay: number, to?: XZ) {
    const p = this.get<Person>(id);
    if (!p) return;
    this.leave(id, delay + 2);
    let t = -delay, sent = false, again = 0, out = false, bound = -1;
    this.tend(id, (dt) => {
      if ((t += dt) < 0) return;
      const a = p.actor;
      if (a) {
        if (sent) return;
        if (a.vehicle || a.state === 'board') {
          if (!out) { out = true; p.alight((v) => holdCar(v)); }
          if (t < 6) return;
        }
        if (a.state === 'hurt' || a.state === 'down') return;
        if (to && bound < 0) { bound = t; p.face = null; p.play('idle').goTo(to, 1.6); return; }
        if (to && p.moving && t - bound < 12 && dist(p.pos, to) > 6) return;
        sent = true;
        this.dismiss(id, p, a);
        return;
      }
      if (!sent || ((again += dt) > 3 && !p.moving)) { sent = true; again = 0; depart(this.st, p, this.rng); }
    });
  }

  private dismiss(id: string, p: Person, a: Actor) {
    p.face = null;
    this.unhook(id);
    this.st.people = this.st.people.filter((q) => q !== p);
    this.w.letGo(a);
    if (!this.bodies.size) this.close();
  }

  driveAway(id: string, r?: Rover) {
    const v = this.get<Vehicle>(id);
    if (!v) return;
    this.follow();
    this.leave(id, 6);
    const go = new Departure(this, v, r);
    this.tend(id, (dt) => go.tick(dt));
  }

  disown(v: Vehicle) {
    for (const b of [...this.bodies.values()]) if (b.it === v) {
      this.bodies.delete(b.id);
      if (this.driver === b) this.driver = null;
      this.set.release(b.id, 'now');
    }
    this.st.cars = this.st.cars.filter((q) => q !== v);
    this.st.rovers = this.st.rovers.filter((q) => q.v !== v);
    if (!this.live && !this.bodies.size) this.close();
  }
}

function holdCar(v: Vehicle) {
  const b = v.body;
  if (b?.isValid?.() && b.isDynamic()) b.setLinvel({ x: 0, y: Math.min(0, b.linvel().y), z: 0 }, true);
}

class Departure {
  private sc: Scene;
  private v: Vehicle;
  private r: Rover | undefined;
  private wait = 0;
  private still = 0;
  private joined = false;
  private tries = 0;

  constructor(sc: Scene, v: Vehicle, r?: Rover) {
    this.sc = sc; this.v = v; this.r = r;
    v.indicator = null;
    if (r) { this.wait = 2.5; driveOff(sc.st, r, sc.rng, 11); r.laneTo = Math.min(3, Math.max(1.2, r.path.sample(r.s + 10).width / 4)); }
  }

  private join() {
    const { v } = this, ctx = this.sc.st.ctx, T = ctx.services.traffic;
    if (!T || this.r?.reeling) return false;
    const give = v.giveWay;
    v.giveWay = undefined;
    looseOf(v)?.clear();
    const was = v.driver;
    if (adoptCar(ctx, v)) { spare(v); this.sc.disown(v); return true; }
    if (!this.r && Math.abs(v.speed) < 1 && T.curbside) {
      v.driver = 'none';
      if (T.curbside.depart(v)) { spare(v); this.sc.disown(v); return true; }
      v.driver = was;
    }
    if (T.cruise?.(v)) return this.aboard();
    v.giveWay = give;
    return false;
  }

  private aboard() {
    const { st } = this.sc, v = this.v;
    v.giveWay = undefined;
    st.rovers = st.rovers.filter((q) => q.v !== v);
    this.r = undefined; this.joined = true; this.still = 0;
    return true;
  }

  private trip() {
    const T = this.sc.st.ctx.services.traffic, v = this.v;
    if (!T?.driveTo) return;
    const to = wayHome(this.sc.host.sites.graph('legal'), xz(v), v.yaw, this.sc.rng, this.sc.host.sites.geo);
    this.tries++;
    void T.driveTo(v, to[0], to[1], { speed: 11 });
    if (T.info?.(v)) this.aboard();
  }

  tick(dt: number) {
    const { v, sc } = this, T = sc.st.ctx.services.traffic;
    if (!sc.st.alive(v)) return;
    this.wait -= dt;
    if (this.r) {
      const me = sc.st.ctx.services.player;
      this.r.want = yieldTo(11, v, me.position.x - v.position.x, me.position.z - v.position.z, me.vehicle ? me.vehicle.size.z / 2 : 0);
      if (this.wait > 0) return;
      this.wait = 1;
      if (this.join()) return;
      if (++this.tries > 4 && this.tries % 4 === 1 && Math.abs(this.r.lane - this.r.laneTo) < 1) { this.trip(); if (this.joined) return; }
      if (this.r.path.length - this.r.s < 30) driveOff(sc.st, this.r, sc.rng, 11);
      return;
    }
    if (this.wait > 0) return;
    this.wait = 1.5;
    const info = T?.info?.(v);
    if (this.joined && info) {
      this.still = Math.abs(v.speed) < 0.3 && (info.waiting === 'none' || info.waiting === 'held') ? this.still + 1.5 : 0;
      if (this.still >= 3) { T!.release(v); this.joined = false; this.still = 0; }
      return;
    }
    this.joined = false;
    if (Math.abs(v.speed) > 2 && !v.kinematic) return;
    if (sc.st.ctx.services.vehicles.status?.(v)?.flipped) return;
    if (this.join()) return;
    if (this.tries < 6) this.trip();
  }
}

export function keepScene(st: Stage, how: Outcome, abrupt: boolean) {
  const sc = byStage.get(st);
  if (!sc) return false;
  if (abrupt) { sc.close(); return true; }
  sc.settle(how);
  return true;
}

export const ahead = (from: XZ, yaw: number, p: XZ) => { const f = fwd(yaw), d = dist(from, p) || 1; return ((p[0] - from[0]) * f[0] + (p[1] - from[1]) * f[1]) / d; };

const claims = new WeakMap<object, Scene>();
export function claim<L extends object>(l: L, sc: Scene): L { claims.set(l, sc); return l; }
export const claimed = (l: object) => claims.get(l);

export function stageFor(layout: unknown, rng: Rng): Stage | null {
  const sc = layout && typeof layout === 'object' ? claims.get(layout) : undefined;
  if (!sc?.stands) return null;
  sc.resume(rng);
  return sc.st;
}
export const resumed = (st: Stage) => !!byStage.get(st)?.resumed;

const hosts = new WeakMap<object, PackHost>();
export const know = (host: PackHost) => { hosts.set(host.sites, host); };
export const hostOf = (sites: object) => hosts.get(sites);

export interface Early { early?: { min: number; max: number; ok(p: XZ): boolean } }
export const earlyOf = (e: object) => (e as Early).early;
