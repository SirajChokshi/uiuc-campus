import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import { heading, Onward, straightLeg } from '../../../pedestrians/people-pop/onward.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { at, local } from '../../packs/jobs/roads.ts';
import type { Figure } from '../../packs/jobs/shift.ts';
import type { Driver, Routes } from '../../play-popin/pursuit/contract.ts';
import { driverFor } from '../../play-popin/pursuit/drive/driver.ts';
import { taken, under } from '../../play-popin/pursuit/hard-play-popin/exit.ts';
import { forget, held } from '../../play-real/jobs/enrol.ts';
import type { Sites } from '../../sites.ts';
import type { QuestWorld } from '../api.ts';
import { adoptCar } from '../hooks.ts';
import { driverOf, seatDriver, seedOf, shownLook } from '../persona.ts';

export interface Street { ctx: Ctx; w: QuestWorld; sites: Sites; routes: Routes; rng: () => number }

export const UNSEEN = 1.5, NEARBY = 30;
const STUCK = 14;

const me = (st: Street): XZ => at(st.ctx.services.player.position);

export abstract class Leaver {
  id = '';
  age = 0;
    hidden = 0;
    going = false;
  gone = false;
  protected st: Street;
  private look = 0;
  abstract readonly size: number;
  constructor(st: Street) { this.st = st; }
  abstract get at(): XZ;
  abstract alive(): boolean;
  abstract drop(): void;
  protected abstract step(dt: number): void;

  tick(dt: number): boolean {
    this.age += dt;
    this.step(dt);
    if (this.gone) return false;
    if ((this.look -= dt) > 0) return false;
    this.look = 0.25;
    const p = this.at, d = dist(p, me(this.st));
    if (!this.st.w.areas.loaded(p, true)) return true;
    this.hidden = this.st.w.seen(p, this.size) ? 0 : this.hidden + 0.25;
    return this.going && this.hidden >= UNSEEN && d > NEARBY;
  }
}

export type CarMode = 'wait' | 'drive' | 'parked' | 'stuck';

export class Car extends Leaver {
  readonly size = 3;
  readonly v: Vehicle;
  d: Driver;
  mode: CarMode = 'wait';
    wait = 0;
    awaited = false;
  hurry = false;
    siren = 0;
    home: { at: XZ; yaw: number } | null = null;
    crew?: () => Figure | null;
  onCrew?: (f: Figure) => void;
    rider: Walker | null = null;
  private still = 0; private mark: XZ; private adopted = false;

  constructor(st: Street, v: Vehicle, d?: Driver) {
    super(st); this.v = v; this.mark = at(v.position);
    this.d = d ?? driverFor(st.ctx, v, () => me(st));
  }
  get at() { return at(this.v.position); }
  alive() {
    if (this.gone) return false;
    const ok = this.adopted ? !!this.rider : this.v.driver !== 'player' && this.st.ctx.services.vehicles.all.includes(this.v);
    if (!ok && this.rider) { this.rider.drop(); this.rider = null; }
    return ok;
  }
  get usable() { return !this.adopted && this.alive(); }
  get drivable() {
    const s = this.st.ctx.services.vehicles.status?.(this.v);
    return this.v.health > 0 && (!s || (s.drivable && !s.flipped));
  }

  leave(wait: number, hurry = false) { this.mode = 'wait'; this.wait = wait; this.hurry = hurry; this.going = false; this.age = 0; this.hidden = 0; }
  park() {
    this.mode = 'parked'; this.awaited = false; this.age = 0; this.hidden = 0;
    if (this.d.state !== 'parked') this.d.halt();
    this.going = this.st.sites.onRoadway(this.at);
  }

  setOff() {
    const { v, d, st } = this;
    this.home = null; this.awaited = false;
    if (!this.drivable) { this.park(); return; }
    v.unoccupied = false; v.siren = false;
    driverOf(st.ctx.services.characters, v, { seed: seedOf(`patrol:${v.id}`), outfit: v.kind === 'police' ? 'police' : 'casual', backpack: false });
    this.mode = 'drive'; this.going = true; this.still = 0; this.mark = this.at;
    st.ctx.services.traffic?.release(v);
    if (!this.hurry && adoptCar(st.ctx, v)) { this.adopted = true; return; }
    d.hold(false);
    this.cruising = false; this.drove = 0; this.join = 1;
    if (this.hurry) { d.speed = 16; d.go(null); return; }
    if (d.state === 'drive') d.halt();
    if (this.cruise() || this.trip()) return;
    this.own();
  }
    private cruising = false; private drove = 0; private join = 0; private trips = 0;
  private cruise() {
    if (!this.st.ctx.services.traffic?.cruise?.(this.v)) return false;
    this.v.indicator = null;
    return (this.cruising = true);
  }
  private trip() {
    const T = this.st.ctx.services.traffic, { v, st } = this;
    if (!T?.driveTo) return false;
    const way = st.routes.escape(this.at, v.yaw, me(st), 'direct', 500, st.rng);
    if (!way) return false;
    const to = way.sample(way.length).at, n = ++this.trips;
    this.cruising = true; v.indicator = null;
    void T.driveTo(v, to[0], to[1], { speed: 11 }).then((ok) => {
      if (n !== this.trips || !this.cruising || this.mode !== 'drive' || !this.usable) return;
      this.cruising = false;
      if (!(ok && (this.cruise() || this.trip()))) this.own();
    });
    return true;
  }
  private own() {
    this.cruising = false; this.trips++;
    this.st.ctx.services.traffic?.release(this.v);
    this.d.speed = 9; this.join = 2;
    this.d.go(this.st.routes.escape(this.at, this.v.yaw, me(this.st), 'direct', 600, this.st.rng));
  }

  greet() { const f = this.crew?.(); if (f) { this.crew = undefined; this.onCrew?.(f); } }

  override tick(dt: number) {
    const r = this.rider;
    if (r && (r.tick(dt) || r.gone)) { r.drop(); this.rider = null; }
    const out = super.tick(dt);
    return out && !this.rider;
  }

  protected step(dt: number) {
    const { v, d } = this;
    if (this.adopted) return;
    if (this.siren > 0 && (this.siren -= dt) <= 0) v.siren = false;
    this.greet();
    switch (this.mode) {
      case 'wait':
        if (d.state === 'halt') d.tick(dt);
        else if (d.state === 'drive') d.halt();
        this.wait -= dt;
        if (this.wait <= 0 && !this.awaited && d.state !== 'halt') this.setOff();
        return;
      case 'drive': {
        this.drove += dt;
        if (!this.cruising) {
          d.tick(dt);
          if (d.arrived || d.state !== 'drive') d.go(null);
          if (this.hurry && this.drove > 8) { this.hurry = false; d.speed = 11; }
          if (!this.hurry && (this.join -= dt) <= 0 && v.speed > 4) { this.join = 1; this.cruise(); }
        }
        if (dist(this.at, this.mark) > 6) { this.mark = this.at; this.still = 0; return; }
        this.still += dt;
        if (this.cruising && this.still > STUCK && this.drove < STUCK * 1.5) { this.still = 0; this.own(); }
        else if (this.still > (this.cruising ? STUCK * 3 : STUCK)) {
          this.cruising = false; this.trips++;
          this.st.ctx.services.traffic?.release(v);
          d.halt(); if (!v.kinematic) v.control(0, 0, 1);
          this.mode = 'stuck';
        }
        return;
      }
      case 'parked': case 'stuck':
        if (d.state === 'halt') d.tick(dt);
        return;
      default: { const never: never = this.mode; void never; }
    }
  }

  drop() {
    if (this.gone) return;
    this.gone = true;
    this.rider?.drop(); this.rider = null;
    const S = this.st.ctx.services;
    if (this.adopted || !S.vehicles.all.includes(this.v) || this.v.driver === 'player') return;
    S.traffic?.release(this.v); S.vehicles.remove(this.v);
  }
}

export function doorOf(st: Street, v: Vehicle, from: XZ): XZ | null {
  const c = at(v.position), w = v.size.x / 2 + 0.6, l = v.size.z / 2 + 0.7;
  const free = (p: XZ) => !st.sites.blocked(p, 0.3) && !taken(st.ctx, v, p);
  const sides = [local(c, v.yaw, 0.3, -w), local(c, v.yaw, 0.3, w)].filter(free).sort((a, b) => dist(a, from) - dist(b, from));
  return sides[0] ?? [local(c, v.yaw, -l), local(c, v.yaw, l)].filter(free).sort((a, b) => dist(a, from) - dist(b, from))[0] ?? null;
}

export const climbing = (f: Figure) => !!f.ch.object.userData?.actor || (!f.goal && !f.each && f.moving);

export class Walker extends Leaver {
  readonly size = 1;
  readonly f: Figure;
    wait = 0;
  pace = 1.5;
  car: Car | null = null;
    home: { at: XZ; yaw: number } | null = null;
  private mode: 'wait' | 'board' | 'in' | 'walk' = 'wait';
  private on = new Onward(0);
  private tried = 0; private n: number;
  private freed?: () => void;

  constructor(st: Street, f: Figure, freed?: () => void) { super(st); this.f = f; this.freed = freed; this.n = Math.floor(st.rng() * 5); }
  get at() { return this.f.p; }
  alive() { return !this.gone; }
  get waiting() { return this.mode === 'wait'; }

  leave(wait: number, car: Car | null, pace = 1.5) {
    this.wait = wait; this.pace = pace; this.age = 0; this.hidden = 0; this.going = false; this.mode = 'wait';
    this.car = car && car.usable && car.drivable && dist(car.at, this.f.p) < 30 ? car : null;
    if (this.car) { this.car.mode = 'wait'; this.car.awaited = true; this.car.going = false; this.car.wait = Math.max(this.car.wait, 1); }
  }
  flee(pace = 4.2) { this.leave(0, null, pace); this.mode = 'walk'; this.going = true; }

  aboard(car: Car | null) {
    this.mode = 'in'; this.car = car;
    if (car) { car.leave(1); car.awaited = true; }
  }
  private seated() {
    const c = this.car, C = this.st.ctx.services.characters;
    if (c?.usable) seatDriver(C, c.v, shownLook(this.f.ch, undefined, { role: 'driver' }, C));
    this.car = null; this.drop(); if (c?.usable) c.setOff();
  }

  private walkOff() {
    if (this.car) { const c = this.car; this.car = null; if (c.alive() && c.awaited) c.park(); }
    this.home = null; this.mode = 'walk'; this.going = true;
    if (this.f.goal) { this.f.goal = undefined; this.f.arrive = undefined; this.f.play('idle'); }
  }

  private board() {
    const c = this.car, f = this.f;
    if (!c || !c.usable || !c.drivable) { this.walkOff(); return; }
    const door = doorOf(this.st, c.v, f.p);
    if (!door) { this.walkOff(); return; }
    this.mode = 'board'; this.tried = 0; this.home = null; c.home = null;
    f.walk(() => door, Math.max(this.pace, 1.6), () => {
      if (this.gone || this.car !== c) return;
      if (!c.usable || dist(f.p, door) > 2.5) { this.walkOff(); return; }
      f.enter(c.v, () => { if (!this.gone) this.seated(); });
    });
    f.around(c.v);
  }

  protected step(dt: number) {
    const f = this.f, p = me(this.st);
    f.tick(dt);
    if (this.gone || held(f.ch) || climbing(f)) return;
    if (this.mode === 'in') { this.seated(); return; }
    switch (this.mode) {
      case 'wait':
        if ((this.wait -= dt) > 0) return;
        f.watch(null);
        if (this.car) this.board(); else this.walkOff();
        return;
      case 'board':
        if (!this.car?.usable || (this.tried += dt) > 16) this.walkOff();
        return;
      case 'walk': {
        const st = this.st;
        this.on.tick(dt, !!f.goal, f.p, (tries, legs) => straightLeg(st.sites, f.p, heading(f.p, p, f.yaw, legs + tries), legs + tries + this.n), (to) => {
          f.walk(() => to, this.pace);
          for (const v of st.ctx.services.vehicles.near(f.p[0], f.p[1], 8)) if (under(v, f.p, 4)) { f.around(v); break; }
        });
        if (this.pace > 2 && this.age > 8) this.pace = 2;
        return;
      }
      default: { const never: never = this.mode; void never; }
    }
  }

  drop() {
    if (this.gone) return;
    this.gone = true;
    if (this.car?.awaited && this.car.alive()) { this.car.awaited = false; this.car.v.unoccupied = false; }
    forget(this.f.ch); this.f.ch.object.removeFromParent(); this.f.ch.dispose();
    this.freed?.();
  }
}

export class Scenery extends Leaver {
  readonly size = 14;
  readonly root: THREE.Object3D;
  private tend: (dt: number) => void; private off: () => void;
  constructor(st: Street, root: THREE.Object3D, tend: (dt: number) => void, off: () => void) { super(st); this.root = root; this.tend = tend; this.off = off; this.going = true; }
  get at() { return at(this.root.position); }
  alive() { return !this.gone; }
  protected step(dt: number) { this.tend(dt); }
  drop() { if (this.gone) return; this.gone = true; this.off(); }
}
