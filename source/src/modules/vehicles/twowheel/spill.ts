import { ridersMayBeRunOver } from '../peaceful-riders/rules.ts';
import { ridersKept } from '../peaceful-riders/borrow.ts';
import { Vector3 } from 'three/webgpu';
import type { Road } from '../../../core/data.ts';
import { isDrivable, yawForward } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { climbOn, followAfoot, unfollow } from '../../characters/animseat/climbon.ts';
import type { Anim } from '../../characters/api.ts';
import { keepWalking } from '../../pedestrians/people-pop/onward.ts';
import type { Actor } from '../../pedestrians/api.ts';
import { keepFrames } from '../ncarin2/unseat.ts';
import { Strewn } from '../nride/strewn.ts';
import { driverOf, noteDriver, noteWalker, seatDriver, saidBy, speakerFor, onFoot } from '../occupant.ts';
import type { Car } from '../vehicle.ts';
import { RideChassis, type Knock } from './chassis.ts';
import { Fall } from './fall.ts';
import { clamp, FLAT, lieLift, thrownBy, tip, topples } from './model.ts';

const ANNOYED = ['Hey! Watch it!', 'Are you kidding me?', 'I was riding there!', "Look where you're going!", 'Come on!'];
const SHAKEN = ["Ow... I'm okay.", 'What just happened?', 'My bike!', 'Whoa, whoa!'];
const GRIPES: Anim[] = ['angry', 'angry', 'point', 'shake_head', 'shrug'];
const MOST_DOWN = 3, MOST_RIDING = 4, MOST_WALKING = 2;
const ridable = (r: Road) => (isDrivable(r) || r.kind === 'cycleway') && !r.tunnel;
const far = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

interface Blow { force: number; dx: number; dz: number; wx: number; wz: number; by?: Car }

interface Spill {
  v: Car;
  blow: Blow | null;
  rider: boolean;
  side: number;
  from: number;
  t: number;
  fall: Fall | null;
  thudded: boolean;
  lift: number; y: number;
}

interface Onward { v: Car; t: number; legs: number; over: boolean; leg: number }

export class Spills {
  private ctx: Ctx;
  private rng: () => number;
  private list: Spill[] = [];
  private onward: Onward[] = [];
  private walkers: { a: Actor; t: number }[] = [];
  private view = new Vector3();
  private saidAt = -9;
  private strewn: Strewn;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.rng = ctx.rng('twowheel-spills');
    this.strewn = new Strewn(ctx);
    keepFrames(ctx, this);
    const ev = ctx.events;
    ev.on('traffic:handover', (e) => {
      const v = e.vehicle as Car;
      if (e.reason !== 'hit' || !this.ambient(v)) return;
      this.forget(v);
      const [fx, fz] = yawForward(v.yaw), sp = Math.max(0, v.speed);
      this.add(v, { force: 0, dx: 0, dz: 0, wx: fx * sp, wz: fz * sp }, true);
    });
    ev.on('vehicle:crash', (e) => {
      this.crash(e.vehicle as Car, e.other as Car | undefined, e.force);
      this.crash(e.other as Car | undefined, e.vehicle as Car, e.force);
    });
    ev.on('vehicle:enter', (e) => {
      const s = this.find(e.vehicle as Car);
      if (s?.fall) this.walkOff(s.v, s.fall);
      this.forget(e.vehicle as Car);
    });
  }

  readonly knock: Knock = (c, dx, dz, wx, wz) => {
    const v = c.owner as Car | undefined;
    if (!v?.spec?.two) return;
    const force = Math.hypot(dx, dz), s = this.find(v);
    if (s) {
      if (s.blow) { s.blow.force = Math.max(s.blow.force, force); s.blow.dx = dx; s.blow.dz = dz; }
      return;
    }
    if (v.driver === 'none' && v.enterable && topples(force) && this.mine(v)) this.add(v, { force, dx, dz, wx, wz }, false);
  };

  private mine(v: Car) { return (v.owner === 'vehicles' || v.owner === 'traffic') && !this.ctx.services.vehicles.status?.(v).locked; }
  private ambient(v: Car) { return ridersMayBeRunOver() && v.alive && v.owner === 'traffic' && !!v.spec?.two && v.enterable && !v.unoccupied; }
  private find(v: Car) { return this.list.find((q) => q.v === v); }
  private crash(v: Car | undefined, by: Car | undefined, force: number) {
    if (!v?.spec?.two || !v.alive) return;
    const s = this.find(v);
    if (s) {
      if (s.blow) { s.blow.force = Math.max(s.blow.force, force); s.blow.by = by; }
      return;
    }
    if (v.driver === 'none' && v.enterable && v.chassis && this.mine(v) && topples(force)) this.add(v, { force, dx: 0, dz: 0, wx: 0, wz: 0, by }, false);
  }

  private add(v: Car, blow: Blow | null, rider: boolean) {
    if (rider) noteDriver(this.ctx.services.characters, v);
    const s: Spill = { v, blow, rider, side: 1, from: v.roll, t: 0, fall: null, thudded: false, lift: 0, y: NaN };
    this.list.push(s);
    return s;
  }

  abandon(v: Car, side: number, upright = false) {
    this.forget(v);
    const s = this.add(v, null, false);
    s.side = side;
    if (!upright) { s.t = 1; s.thudded = true; }
  }

  forget(v: Car) {
    const i = this.list.findIndex((q) => q.v === v);
    if (i >= 0) this.drop(i);
    for (let j = this.onward.length - 1; j >= 0; j--) if (this.onward[j].v === v) this.onward.splice(j, 1);
  }

  private drop(i: number) {
    const s = this.list[i], v = s.v;
    this.list.splice(i, 1);
    unfollow(s.fall?.who?.object); s.fall?.dispose(); s.fall = null;
    if (v.chassis instanceof RideChassis) v.chassis.ask.lying = false;
    this.unlift(s);
  }
  private unlift(s: Spill) {
    if (s.lift && !s.v.chassis && s.v.position.y === s.y) s.v.position.y -= s.lift;
    s.lift = 0;
  }

  private sound(v: Car, name: string, volume: number, pitch = 1) {
    this.ctx.services.audio?.play(name, { at: { x: v.position.x, y: v.position.y + 0.3, z: v.position.z }, volume, pitch });
  }
  private pick<T>(a: readonly T[]) { return a[Math.floor(this.rng() * a.length) % a.length]; }

  private say(v: Car, f: Fall, text: string) {
    const { time, events, services } = this.ctx;
    if (time - this.saidAt < 4 || far(f.pos, services.player.position) > 17) return;
    this.saidAt = time;
    events.emit('ped:say', { text, x: f.pos.x, y: f.pos.y + 2, z: f.pos.z, ped: speakerFor(v.id, f.pos, f.look), ...saidBy(f.look), kind: 'annoyed' });
  }

  private start(s: Spill): boolean {
    const { ctx } = this, S = ctx.services, v = s.v, b = s.blow!, by = b.by;
    s.blow = null;
    const l = v.body?.isValid() ? v.body.linvel() : { x: 0, z: 0 };
    let dx = b.dx, dz = b.dz;
    if (Math.hypot(dx, dz) < 0.5 && by) {
      dx = v.position.x - by.position.x; dz = v.position.z - by.position.z;
      const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    }
    const [fx, fz] = yawForward(v.yaw), across = -fz * dx + fx * dz;
    s.side = Math.abs(across) > 0.15 * (Math.hypot(dx, dz) || 1) ? Math.sign(across) : v.roll > 0.05 ? -1 : v.roll < -0.05 ? 1 : this.rng() < 0.5 ? 1 : -1;
    if (!s.rider) {
      const room = (k: number) => !ctx.physics.raycast({ x: v.position.x, y: v.position.y + 0.5, z: v.position.z }, { x: -fz * k, y: 0, z: fx * k }, 1.1, GROUP.static | GROUP.prop);
      if (!room(s.side) && room(-s.side)) s.side = -s.side;
      return true;
    }
    if (v.driver === 'ai') v.driver = 'none';
    if (far(v.position, S.player.position) > 60 || this.list.filter((q) => q.fall).length >= MOST_DOWN) return false;
    const byCar = !!by && !by.spec?.two, force = b.force || Math.hypot(l.x - b.wx, l.z - b.wz);
    const hard = thrownBy(force, byCar);
    const moving = Math.hypot(l.x, l.z) > Math.hypot(b.wx, b.wz) ? { x: l.x, y: 0, z: l.z } : { x: b.wx, y: 0, z: b.wz };
    const culprit = by?.driver === 'player' ? S.player.position : null;
    const f: Fall = (s.fall = new Fall(ctx, v, moving, -s.side, () => this.sound(v, 'body_fall', hard ? 0.9 : 0.5), {
      look: driverOf(ctx.services.characters, v),
      lie: hard ? clamp(1.1 + force * 0.05, 1.3, 2.2) : 0.8,
      rise: hard ? 1.1 : 0.8,
      pace: 3.6,
      grumble: { at: () => (culprit && far(culprit, f.pos) < 25 ? culprit : null), anim: this.pick(GRIPES), seconds: hard ? 1.4 : 1, begin: () => this.say(v, f, this.pick(force > 14 ? SHAKEN : ANNOYED)) },
    }));
    followAfoot(f.who?.object);
    s.side = f.side;
    if (hard && byCar && force > 8) S.pedestrians?.spectacle?.(v.position.x, v.position.z, force);
    return true;
  }

  update(dt: number) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const s = this.list[i], v = s.v;
      if (!v.alive || v.driver === 'player' || v.kinematic || (v.driver === 'ai' && !s.rider) || (v.chassis instanceof RideChassis && v.chassis.moved && !s.blow)) { this.drop(i); continue; }
      if (s.blow) {
        if (v.chassis instanceof RideChassis) v.chassis.moved = false;
        if (!this.start(s)) { this.drop(i); continue; }
      }
      this.unlift(s);
      if (dt > 0) {
        s.t += dt;
        s.fall?.update(dt, false);
        if (s.fall && (s.fall.done || s.t > 14)) { if (this.recover(i)) continue; }
      }
      if (v.chassis instanceof RideChassis) v.chassis.ask.lying = true;
      const over = s.fall ? s.fall.over : tip(s.t);
      if (!s.thudded && over > 0.95) { s.thudded = true; this.sound(v, 'crash_bike', 0.35, 1.15 + this.rng() * 0.15); }
      v.roll = -s.side * FLAT * over + s.from * (1 - over);
      v.pitch = 0;
      if (s.fall) v.slip = 0;
      const lift = lieLift(v.roll);
      v.position.y += lift;
      if (!v.chassis) { s.lift = lift; s.y = v.position.y; }
    }
    if (dt > 0) this.tidy(dt);
    this.strewn.update(this.list);
  }

  private recover(i: number) {
    const s = this.list[i], v = s.v, f = s.fall!;
    const able = !v.disabled && v.health > 20 && f.gap < 5 && this.onward.length < MOST_RIDING;
    if (able && this.send(v)) {
      seatDriver(this.ctx.services.characters, v, f.look);
      climbOn(v.object, f.who?.object);
      this.drop(i);
      v.roll *= 0.3;
      this.sound(v, 'bike_mount', 0.6);
      return true;
    }
    this.walkOff(v, f);
    unfollow(f.who?.object); f.dispose(); s.fall = null;
    s.rider = false; s.from = 0; s.t = 0.45 * Math.sqrt(f.over); s.thudded = f.over > 0.9;
    return false;
  }

  private send(v: Car, was?: Onward) {
    const T = this.ctx.services.traffic;
    if (ridersKept(v)) return false;
    if (!T?.info) return false;
    const me = this.ctx.services.player.position, [fx, fz] = yawForward(v.yaw);
    const q: Onward = was ?? { v, t: 0, legs: 0, over: false, leg: 0 };
    for (const turn of [0, 0.8, -0.8, 1.6, -1.6, Math.PI]) {
      const c = Math.cos(turn), n = Math.sin(turn);
      const ax = fx * c - fz * n + (v.position.x - me.x) * 0.01, az = fz * c + fx * n + (v.position.z - me.z) * 0.01, d = Math.hypot(ax, az) || 1;
      const h = this.ctx.geo.nearestRoad(v.position.x + (ax / d) * 300, v.position.z + (az / d) * 300, 120, ridable);
      if (!h) continue;
      const before = v.driver, leg = ++q.leg;
      q.over = false;
      void T.driveTo(v, h.x, h.z).then(() => { if (q.leg === leg) q.over = true; });
      if (!T.info(v)) { v.driver = before; continue; }
      q.legs++;
      v.used = true; v.leftAt = this.ctx.time;
      if (!was) this.onward.push(q);
      return true;
    }
    return false;
  }

  private walkOff(v: Car, f: Fall) {
    const P = this.ctx.services.pedestrians;
    if (!P?.spawnActor || this.walkers.length >= MOST_WALKING) return;
    const a = P.spawnActor({ x: f.pos.x, y: f.pos.y, z: f.pos.z }, f.yaw, { ...onFoot(f.look), indoor: false, greet: false });
    if (!a) return;
    noteWalker(this.ctx.services.characters, a, f.look);
    this.walkers.push({ a, t: 0 });
    const turn = this.rng() * Math.PI * 2;
    void a.walkTo({ x: f.pos.x + Math.cos(turn) * 80, z: f.pos.z + Math.sin(turn) * 80 });
  }

  private unseen(p: { x: number; y: number; z: number }) {
    const cam = this.ctx.camera, d = far(p, cam.position);
    if (d > 220) return true;
    if (d < 70) return false;
    cam.getWorldDirection(this.view);
    return ((p.x - cam.position.x) * this.view.x + (p.z - cam.position.z) * this.view.z) / d < 0.2;
  }

  private tidy(dt: number) {
    const S = this.ctx.services;
    for (let i = this.onward.length - 1; i >= 0; i--) {
      const q = this.onward[i], v = q.v;
      q.t += dt;
      if (!v.alive || v.owner !== 'traffic' || ridersKept(v)) { this.onward.splice(i, 1); continue; }
      if (!S.traffic?.info?.(v) || S.traffic.driver?.(v)) { this.onward.splice(i, 1); continue; }
      if (this.unseen(v.position) || (S.traffic.density === 0 && far(v.position, S.player.position) > 50)) {
        this.onward.splice(i, 1); S.vehicles.remove(v);
        continue;
      }
      if (q.over && (q.legs < 8 || far(v.position, S.player.position) < 50) && !this.send(v, q)) q.over = false;
    }
    for (let i = this.walkers.length - 1; i >= 0; i--) {
      const w = this.walkers[i];
      w.t += dt;
      keepWalking(w.a, dt, S.player.position, 1.6);
      if (w.t > 90 || w.a.state === 'removed' || (w.t > 15 && this.unseen(w.a.position)) || (w.t > 15 && far(w.a.position, S.player.position) > 45)) { w.a.remove(); this.walkers.splice(i, 1); }
    }
  }
}
