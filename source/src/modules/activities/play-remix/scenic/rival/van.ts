import { genderHash } from '../../../../characters/api.ts';
import type { XZ } from '../../../../../core/data.ts';
import { yawFromDir } from '../../../../../core/geo.ts';
import { GROUP } from '../../../../../core/physics.ts';
import { keepCompany } from '../../../../traffic/peaceful-chase/block.ts';
import { variantAllowed } from '../../../peaceful-friendly/variants.ts';
import type { Ctx } from '../../../../../core/types.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { dist, Path } from '../../../graph.ts';
import { clamp, local, relative, xz } from '../../../packs/roadtrips/routes.ts';
import { linger } from '../../../packs/roadtrips/trip.ts';
import { Driver } from '../../../packs/story/driver.ts';
import { attempt } from '../../../packs/story/hooks.ts';
import { toPath } from '../../../packs/story/rules.ts';
import { inSight } from '../../../packs/story/sight.ts';
import { worldOf } from '../../../play-world/trips/cast.ts';
import type { Tour } from '../api.ts';
import type { Guide } from './guides.ts';
import { recurringLook, seatDriver } from '../../persona.ts';

const PAST = 35;

const joinAt = (p: Path) => Math.min(p.length * 0.5, 220);
function turnsBack(lead: Path, mine: Path, s: number) {
  const a = lead.sample(lead.length - 15).at, b = mine.sample(s + 15).at, j = mine.sample(s).at;
  return (j[0] - a[0]) * (b[0] - j[0]) + (j[1] - a[1]) * (b[1] - j[1]) < -60;
}
const line = (a: XZ, b: XZ) => new Path([{ at: a, width: 9 }, { at: dist(a, b) < 1 ? [a[0] + 1, a[1]] : b, width: 9 }]);

function cut(p: Path, len: number): Path {
  if (len >= p.length - 1) return p;
  const end = Math.max(2, len);
  return toPath([...p.points.filter((_q, i) => p.s[i] < end - 1).map((q) => q.at), p.sample(end).at], 9);
}

class Manners {
  private jam = 0;
  private soft: Map<number, number> | null = null;
  tick(v: Vehicle, me: Vehicle | null | undefined, dt: number) {
    const close = !!me && me !== v && dist(xz(v), xz(me)) < (this.soft ? 12 : 9);
    this.jam = close && Math.abs(me!.speed) < 2.5 ? this.jam + dt : close ? this.jam : 0;
    if (!this.soft && this.jam > 2.5) this.set(v, true);
    else if (this.soft && !close) this.set(v, false);
  }
  set(v: Vehicle, on: boolean) {
    const b = v.body;
    if (!b?.isValid()) { this.soft = null; return; }
    if (on && !this.soft) {
      this.soft = new Map();
      for (let i = 0; i < b.numColliders(); i++) { const c = b.collider(i), g = c.collisionGroups(); this.soft.set(i, g); c.setCollisionGroups((g & ~GROUP.vehicle) >>> 0); }
    } else if (!on && this.soft) {
      for (const [i, g] of this.soft) if (i < b.numColliders()) b.collider(i).setCollisionGroups(g);
      this.soft = null;
    }
  }
}

export class Van {
  private manners = new Manners();
  car: Vehicle | null = null;
  private ghost: XZ;
  private path: Path;
  private total = 1;
  private left = 0;
  private goal: XZ | null = null;
  private d: Driver | null = null;
  private tail: { speed: number; gap: number; mode: 'follow'; urgent: boolean } | null = null;
  private tailing = false;
  private tailGap = 25;
  private tailPace = 14;
  private retry = 0;
  private check = 2;
  private clearing = 0;
  private wrong = 0;
  private gone = false;
  private t: Tour;
  private g: Guide;
  private ctx: Ctx;
  private real: boolean;

  constructor(t: Tour, g: Guide, start: XZ) {
    this.t = t; this.g = g; this.ctx = t.trip.s.ctx;
    this.real = !!this.ctx.geo && !!this.ctx.services.vehicles && !!worldOf(t.trip.s);
    this.ghost = start; this.path = line(start, start);
  }

  get at(): XZ { return this.alive ? xz(this.car!) : this.ghost; }
  private get alive() { return !!this.car && this.ctx.services.vehicles.all.includes(this.car); }
  get there() { return !this.alive || !this.goal || dist(this.at, this.goal) < 60; }

  private hidden(p: XZ) { return dist(p, this.t.here) > 30 && !inSight(this.ctx, p, 260, 0.3); }
  private route(a: XZ, b: XZ) { return (this.real && this.t.route(a, b)) || line(a, b); }

  static start(t: Tour, to: XZ): XZ {
    const me = t.here, yaw = t.trip.car.yaw, ctx = t.trip.s.ctx;
    const fallback = local(me, yaw, -80, 60);
    if (!ctx.geo || !ctx.services.vehicles) return fallback;
    const mine = t.route(me, to);
    if (!mine) return fallback;
    for (let s = 70; s < Math.min(200, mine.length * 0.5); s += 20) {
      const p = mine.sample(s).at;
      if (dist(p, me) > 60 && !inSight(ctx, p, 260, 0.3)) return p;
    }
    const s = joinAt(mine), j = mine.sample(s), face = yawFromDir(j.dx, j.dz);
    let best: XZ | null = null, score = Infinity, tried = 0;
    const seen: XZ[] = [];
    for (const r of [80, 120, 170]) for (const a of [1.57, -1.57, 2.2, -2.2, 1, -1]) {
      if (tried > 8 || score < 30) break;
      const q = local(j.at, face, Math.cos(a) * r, Math.sin(a) * r), h = ctx.geo.nearestRoad(q[0], q[1], 50);
      if (!h || h.road.kind === 'service') continue;
      const p: XZ = [h.x, h.z];
      if (dist(p, me) < 60 || inSight(ctx, p, 260, 0.3) || seen.some((o) => dist(o, p) < 40) || mine.project(p).d < 30) continue;
      seen.push(p); tried++;
      const way = t.route(p, j.at);
      if (!way) continue;
      const k = Math.abs(way.length - s * 0.7) + (turnsBack(way, mine, s) ? 300 : 0);
      if (k < score) { score = k; best = p; }
    }
    return best ?? fallback;
  }

  static behind(t: Tour): XZ {
    const me = t.here, yaw = t.trip.car.yaw, ctx = t.trip.s.ctx;
    if (ctx.geo && ctx.services.vehicles) for (const r of [45, 65, 90, 130, 180]) for (const a of [Math.PI, 2.6, -2.6, 2, -2]) {
      const q = local(me, yaw, Math.cos(a) * r, Math.sin(a) * r), h = ctx.geo.nearestRoad(q[0], q[1], 40);
      if (h && dist([h.x, h.z], me) > 35 && !inSight(ctx, [h.x, h.z], 260, 0.3)) return [h.x, h.z];
    }
    return local(me, yaw, -70);
  }

  go(to: XZ, seconds: number) {
    const from = this.at;
    this.untail(); this.clearing = 0;
    this.goal = to; this.left = this.total = Math.max(1, seconds);
    this.path = this.beyond(this.course(from, to));
    if (this.alive) this.steer(this.path);
    else this.retry = 0.1;
  }

  private course(from: XZ, to: XZ): Path {
    const direct = this.route(from, to);
    if (!this.real || dist(from, this.t.here) > 450) return direct;
    const mine = this.t.route(this.t.here, to);
    if (!mine || mine.length < 200 || mine.project(from).d < 10) return direct;
    const s = joinAt(mine), lead = this.t.route(from, mine.sample(s).at);
    if (!lead || lead.length + mine.length - s > direct.length * 1.35 + 80) return direct;
    if (turnsBack(lead, mine, s)) return direct;
    return toPath([...lead.points.map((q) => q.at), ...mine.points.filter((_q, i) => mine.s[i] > s + 2).map((q) => q.at)], 9);
  }
  private beyond(p: Path): Path {
    if (!this.real || p.length < 40) return p;
    const end = p.sample(p.length).at, mine = this.t.route(this.t.here, end), from = mine && mine.length > 30 ? mine : p;
    const a = from.sample(from.length - 15).at, n = dist(a, end) || 1;
    const q: XZ = [end[0] + ((end[0] - a[0]) / n) * PAST * 1.6, end[1] + ((end[1] - a[1]) / n) * PAST * 1.6];
    const h = this.ctx.geo.nearestRoad(q[0], q[1], 25), on = h && this.t.route(end, [h.x, h.z]);
    if (!on || on.length < PAST || on.length > PAST * 4) return p;
    const tail = cut(on, PAST);
    if (from.project(tail.sample(PAST).at).d < 12) return p;
    return toPath([...p.points.map((x) => x.at), ...tail.points.map((x) => x.at)], 9);
  }

  follow(gap: number, pace: number) {
    if (!variantAllowed('roadtrips-scenic', 'rival:copycat')) return;
    this.tailGap = gap; this.tailPace = pace;
    if (this.tailing) return;
    this.tailing = true; this.goal = null;
    if (this.alive) this.chase(); else this.retry = 0.1;
  }

  private appear() {
    if (!this.real || this.gone) return;
    let p = this.ghost, yaw = 0;
    if (this.tailing) {
      p = Van.behind(this.t);
      yaw = yawFromDir(this.t.here[0] - p[0], this.t.here[1] - p[1]);
    } else {
      const s = this.path.length * clamp(1 - this.left / this.total), c = this.path.sample(s);
      p = c.at; yaw = yawFromDir(c.dx, c.dz);
    }
    const S = this.ctx.services, tw = worldOf(this.t.trip.s)!, id = `rival:${this.g.name}`;
    const back = (o: Vehicle) => dist(xz(o), this.t.here) < 350 && (!this.tailing || relative(this.t.here, this.t.trip.car.yaw, xz(o))[0] < 0);
    const want = { kind: this.g.kind, at: p, yaw, opts: { color: this.g.color, driver: 'ai' as const, kinematic: true, enterable: false, label: this.g.firm }, anywhere: back };
    const again = tw.canTake(id, want);
    if (!again) {
      if (!this.hidden(p) || !this.ctx.geo.nearestRoad(p[0], p[1], 15)) { this.retry = 1.5; return; }
      tw.clearFor(id, { traffic: 0 }, { at: p, r: 12 });
    }
    const v = tw.car(id, id, want)?.v;
    tw.lift(id);
    if (!v) { this.real = false; return; }
    this.car = v; p = xz(v);
    S.vehicles.setDamageRules?.(v, { floor: 90 });
    const C = S.characters;
    seatDriver(C, v, recurringLook(C, { name: this.g.name, gender: this.g.gender, age: this.g.age }, { seed: genderHash(this.g.name) % 100000, outfit: 'casual', backpack: false }, 'tour guide'));
    const trip = this.t.trip as { phase?: string };
    linger((dt) => {
      if (this.gone || !this.alive) return false;
      const wait = trip.phase !== undefined && trip.phase !== 'drive';
      if (!wait) this.manners.tick(v, this.t.trip.car, dt);
      if (this.tail) this.tail.speed = wait ? 0.05 : this.pace();
      if (this.d) {
        const want = this.d.want;
        if (wait) this.d.want = 0;
        this.d.update(dt);
        this.d.want = want;
      }
      return true;
    }, () => {});
    if (this.tailing) this.chase();
    else this.steer(dist(p, this.path.sample(0).at) < 5 ? this.path : this.route(p, this.path.sample(this.path.length).at));
  }

  private steer(path: Path) {
    this.d?.park();
    const d = (this.d = new Driver(this.ctx, this.car!, path, 0));
    d.car.indicator = null; d.skill = 0.85; d.yieldTo = () => this.t.here;
    d.want = this.pace();
  }

  private chase() {
    this.d?.park(); this.d = null;
    const v = this.car!, T = this.ctx.services.traffic;
    v.indicator = null;
    const o = { speed: this.pace(), gap: 16, mode: 'follow' as const, urgent: true };
    if (T?.pursue && attempt(() => { keepCompany(T, v, () => this.t.here, o); return !!T.driver?.(v); })) this.tail = o;
    else this.retry = 0;
  }
  private untail() {
    if (this.tail && this.alive) { attempt(() => this.ctx.services.traffic.release(this.car!)); this.car!.setKinematic(true); }
    this.tail = null; this.tailing = false;
  }

  private pace() {
    if (this.tailing) {
      const gap = dist(this.at, this.t.here);
      return clamp(Math.abs(this.t.trip.car.speed) + (gap - this.tailGap) * 0.6, 8, 28);
    }
    const d = this.d;
    if (!d) return 0;
    const left = d.remaining, keep = clamp((left / Math.max(1.5, this.left)) * 1.2 + 1, 5, 27);
    if (!this.goal) return keep;
    const car = this.t.trip.car, me = this.t.here, sp = Math.max(0, car.speed), gap = dist(me, this.at);
    if (gap > 220 || Math.cos(car.yaw - this.car!.yaw) < 0.3) return keep;
    const [f] = relative(me, car.yaw, this.at);
    if (f > 0) return clamp(f < 40 ? Math.max(keep, sp + 3, 10) : Math.max(keep, left > this.left * 5 ? sp + (40 - f) * 0.2 : 0), 5, 27);
    if (keep > 20 || left < 80) return keep;
    return clamp(sp + (-f - 18) * 0.4, 0, 27);
  }

  tick(dt: number) {
    this.left -= dt;
    if (this.tailing) {
      const me = this.t.here, gap = dist(this.ghost, me), step = clamp(gap - this.tailGap, -this.tailPace * dt, (this.tailPace + 6) * dt);
      if (gap > 0.1 && step > 0) this.ghost = [this.ghost[0] + ((me[0] - this.ghost[0]) / gap) * step, this.ghost[1] + ((me[1] - this.ghost[1]) / gap) * step];
    } else this.ghost = this.path.sample(this.path.length * clamp(1 - this.left / this.total)).at;
    if (!this.real) return;
    if (!this.car) { if ((this.retry -= dt) <= 0) this.appear(); return; }
    if (!this.alive) { this.car = null; this.d = null; this.tail = null; this.real = false; return; }
    if (this.tailing && this.makeWay(dt)) return;
    if (this.d) {
      this.d.want = this.pace();
      if (this.tailing && (this.retry -= dt) <= 0 && dist(this.at, this.t.here) > this.tailGap + 15) {
        this.retry = 3;
        const r = this.route(this.at, this.t.here);
        this.steer(cut(r, r.length - 12));
      }
    } else if (this.tailing && !this.tail) {
      const r = this.route(this.at, this.t.here);
      this.steer(cut(r, r.length - 12)); this.retry = 3;
    }
    if (this.tail) {
      this.tail.gap = clamp(this.tailGap - 6, 16, 200);
      if (!this.ctx.services.traffic.driver?.(this.car)) this.tail = null;
    }
    if ((this.check -= dt) <= 0) { this.check = 2; this.catchUp(); }
  }

  private makeWay(dt: number) {
    if (this.clearing > 0) {
      this.clearing -= dt;
      if (this.clearing > 0 && this.d && this.d.remaining > 10) { this.d.want = 16; return true; }
      this.clearing = 0; this.chase();
      return true;
    }
    const car = this.t.trip.car, [f, r] = relative(this.t.here, car.yaw, this.at);
    this.wrong = f > 0 && f < 30 && Math.abs(r) < 5 ? this.wrong + dt : 0;
    if (this.wrong < 1) return false;
    this.wrong = -3;
    const q = local(this.t.here, car.yaw, 120), h = this.ctx.geo.nearestRoad(q[0], q[1], 60), way = h && this.t.route(this.at, [h.x, h.z]);
    if (!way || way.length < 30) return false;
    this.untail(); this.tailing = true; this.clearing = 6;
    this.steer(way); this.d!.want = 16;
    return true;
  }

  private catchUp() {
    const v = this.car!, p = xz(v);
    if (this.tailing || !this.d || this.left < 4 || !this.hidden(p)) return;
    const due = Math.min(this.path.length, 16 * this.left);
    if (this.d.remaining < due + 100) return;
    const c = this.path.sample(this.path.length - due);
    if (!this.hidden(c.at) || dist(c.at, this.t.here) < 80) return;
    this.d.park(); this.d = null;
    const y = this.ctx.services.world?.groundY(c.at[0], c.at[1]) ?? this.ctx.geo.height(c.at[0], c.at[1]);
    v.place(c.at[0], y, c.at[1], yawFromDir(c.dx, c.dz), 0);
    this.steer(this.route(c.at, this.path.sample(this.path.length).at));
  }

  get blocked() {
    if (!this.alive || !this.d || this.d.remaining < 20) return false;
    const [f, r] = relative(this.at, this.car!.yaw, this.t.here);
    return f > 0 && f < 14 && Math.abs(r) < 3.5 && Math.abs(this.car!.speed) < 3;
  }

  honk() { if (this.alive && dist(this.at, this.t.here) < 120) this.t.trip.sound('horn', 0.5, this.car!.position, 1.15); }

  leave(stay = 0, via?: XZ) {
    if (this.gone) return;
    const was = this.alive;
    this.untail();
    this.gone = true;
    if (!was) return;
    const v = this.car!, ctx = this.ctx, S = ctx.services, t = this.t;
    this.d?.park();
    let d: Driver | null = null, legs = 0;
    const manners = this.manners;
    const player = (): XZ => [S.player.position.x, S.player.position.z];
    const first = via && dist(xz(v), via) > 15 ? t.route(xz(v), via) : null;
    let pull: Driver | null = first ? new Driver(ctx, v, first, 0) : null;
    if (pull) { v.indicator = null; pull.want = 12; pull.yieldTo = player; }
    const onward = () => {
      const p = xz(v), me = player(), a = Math.atan2(p[1] - me[1], p[0] - me[0]);
      for (const o of [0, 0.8, -0.8, 1.6, -1.6]) {
        const q: XZ = [p[0] + Math.cos(a + o + legs) * 450, p[1] + Math.sin(a + o + legs) * 450], h = ctx.geo.nearestRoad(q[0], q[1], 200);
        const r = h && t.route(p, [h.x, h.z]);
        if (r && r.length > 120) { d?.park(); d = new Driver(ctx, v, r, 0); v.indicator = null; d.want = 13; d.yieldTo = player; legs++; return; }
      }
      legs = 9;
    };
    const drive = (dt: number, age: number) => {
      manners.tick(v, S.player.vehicle, dt);
      if (age < stay) { pull?.update(dt); return; }
      if (pull) { pull.park(); pull = null; }
      if ((!d || d.remaining < 15) && legs < 4) onward();
      d?.update(dt);
    };
    const stop = () => { if (S.vehicles.all.includes(v)) { pull?.park(); d?.park(); manners.set(v, false); } };
    const tw = worldOf(t.trip.s);
    tw?.sendOff(v, { tick: drive, stop, stay });
  }
}
