
import type { Road, XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { takeBack } from '../cruise.ts';
import { overlap, type Body, type DriveGoal, type Driver } from '../driver.ts';
import { clamp, dist, isStreet, laneOf, Path, smooth, type Edge, type Obstacles, type RoadGraph, type Snap } from '../nav.ts';
import { RESPONSE, type Wanted } from '../wanted.ts';
import { carryOn, findBerth, sweepIn, type Berth, type Scene } from './berth.ts';
import { bearing, otherSide, wayOut, type Exit } from './ways.ts';

export interface Unit {
  v: Vehicle; d: Driver; mode: string; y: number; age: number; idle: number; repath: number;
  goal: XZ; road: Road | null; lane: number; pulling: boolean; rank: number;
}
interface Crew { car: Unit | null; state: string; position: { x: number; z: number } }
export interface SceneHost {
  wanted: Wanted; cars: Unit[]; cops: Crew[]; roads: RoadGraph; obs: Obstacles; bust: unknown;
  known: XZ;
  readonly indoors: boolean;
  routeTo(c: Unit, x: number, z: number, offroad: boolean): boolean;
  roadGoal(c: Unit, speed: number, stopShort: number): DriveGoal;
  bodies(c: Unit, chase?: boolean): Body[];
  snapStreet(x: number, z: number, r: number, comp?: number): Snap | null;
  inView(x: number, z: number): boolean;
  makeCar(x: number, z: number, yaw: number, mode: 'chase'): Unit | null;
  enlist(c: Unit): void;
  park(c: Unit): void;
}

interface Arrival { b: Berth; way: Path; at: XZ; t: number; still: number; curve: Path | null; u: number; top: number; brake: number }
interface Leaving {
  phase: 'wait' | 'out' | 'join' | 'away';
  t: number; ready: number; exit: Exit | null; way: Path | null; still: number; look: number; trips: number; over: boolean; near: number; slow: number; tries: number;
}

const all = new WeakMap<object, Scenes>();
const calm = (c: Unit) => c.mode === 'patrol' || c.mode === 'leave';
const hullOf = (x: number, z: number, yaw: number, hw: number, hl: number): Body => ({ x, z, vx: 0, vz: 0, hw, hl, yaw });

export class Scenes {
  private ctx: Ctx;
  private h: SceneHost;
  private rng: () => number;
  private W: Scene;
  private coming = new Map<Unit, Arrival>();
  private rest = new WeakMap<Unit, number>();
  private sides = new WeakMap<Unit, number>();
  private going = new Map<Unit, Leaving>();
  private done = new WeakSet<Unit>();
  private cueAt = -9;

  static of(ctx: Ctx, force: object) {
    let s = all.get(force);
    if (!s) all.set(force, (s = new Scenes(ctx, force as SceneHost)));
    return s;
  }
  constructor(ctx: Ctx, h: SceneHost) {
    this.ctx = ctx; this.h = h; this.rng = ctx.rng('police-scene');
    this.W = { roads: h.roads, free: (x, z, r) => h.obs.free(x, z, r) };
  }

  leaving(c: Unit) { return this.going.get(c)?.phase ?? null; }

  private sound(name: string, c: Unit, volume: number) {
    const A = this.ctx.services.audio;
    if (A && A.has?.(name) !== false) A.play(name, { at: c.v.position, volume });
  }

  private fleeing() { const v = this.ctx.services.player.velocity; return Math.hypot(v.x, v.z) > 2.5; }


  backup(r0: number, r1: number, mode: string): Unit | null {
    const h = this.h, S = this.ctx.services, p = S.player;
    if (mode !== 'chase' || p.mode !== 'foot' || h.indoors || !h.wanted.level) return null;
    if (this.fleeing()) return null;
    const at = h.known, taken: number[] = [];
    for (const c of h.cars) {
      if (calm(c) || c.mode === 'block') continue;
      let a = this.sides.get(c);
      if (a === undefined) {
        if (c.d.path && c.mode === 'chase') a = bearing(c.d.path, at);
        else if (dist(c.d.x, c.d.z, at[0], at[1]) > 4) { const [fx, fz] = yawForward(c.d.yaw); a = c.mode === 'parked' ? Math.atan2(c.d.z - fz * 30 - at[1], c.d.x - fx * 30 - at[0]) : Math.atan2(c.d.z - at[1], c.d.x - at[0]); }
        else continue;
      }
      taken.push(a);
    }
    if (!taken.length) return null;
    const goal = h.snapStreet(at[0], at[1], 120, h.roads.main);
    if (!goal || !isStreet(goal.edge.road)) return null;
    const e = otherSide(h.roads, goal, at, taken, Math.min(r0, 90), Math.min(r1, 150),
      (x, z) => h.obs.inBounds(x, z, 10) && !h.inView(x, z) && dist(x, z, p.position.x, p.position.z) > 50 && !S.vehicles.near(x, z, 12).length, this.rng);
    if (!e) return null;
    const k = e.fwd ? 1 : -1, dx = e.snap.dx * k, dz = e.snap.dz * k, off = laneOf(e.snap.edge.road);
    const c = h.makeCar(e.snap.x - dz * off, e.snap.z + dx * off, yawFromDir(dx, dz), 'chase');
    if (!c) return null;
    h.enlist(c); c.d.speed = 12; c.road = e.snap.edge.road; c.lane = off;
    this.sides.set(c, e.from);
    return c;
  }


  arrive(c: Unit, dt: number): boolean {
    let A = this.coming.size ? this.coming.get(c) : undefined;
    this.done.delete(c);
    const h = this.h, d = c.d, p = this.ctx.services.player;
    if (p.mode !== 'foot' || (h as { skater?: { rolling: boolean } }).skater?.rolling) { if (A) this.drop(c, 1); return false; }
    const [tx, tz] = h.known, td = dist(d.x, d.z, tx, tz);
    if (!A && td > 110) return false;
    if (h.indoors || !h.wanted.level || h.bust || d.shoved) { if (A) this.drop(c, 1); return false; }
    if (A && (d.path !== A.way || (!A.curve && dist(tx, tz, A.at[0], A.at[1]) > 8))) { this.drop(c, 0); A = undefined; }
    const L = h.wanted.level, r = RESPONSE[L], brake = L <= 1 ? 6.5 : 8.5;
    if (!A) {
      if (c.pulling || !d.path || d.speed < -0.5 || (this.rest.get(c) ?? 0) > this.ctx.time) return false;
      if (!this.sides.has(c)) this.sides.set(c, bearing(d.path, h.known));
      if (d.offroad && (!d.onRoad || !this.h.snapStreet(tx, tz, 16))) return false;
      const runs = this.fleeing(), short = runs ? 0 : Math.min(c.rank, 3) * 8;
      if (d.remaining > 28 + short + (Math.max(0, d.speed) ** 2) / (2 * brake)) return false;
      if (runs && td > 16 + Math.max(0, d.speed) * 0.6 && d.remaining > 10) return false;
      A = this.plan(c, brake) ?? undefined;
      if (!A) { this.rest.set(c, this.ctx.time + 1.2); return false; }
      this.coming.set(c, A);
    }
    A.t += dt;
    A.top = Math.max(A.top, d.speed);
    const bodies = h.bodies(c, true);
    if (!A.curve) {
      const togo = A.b.s - d.s, here = A.way.at(d.s), there = A.way.at(A.b.s);
      if (togo < 24 && here.dx * there.dx + here.dz * there.dz > 0.8) {
        const b = this.choose(c, A.way, d.s) ?? A.b, curve = sweepIn(d.x, d.z, d.yaw, b);
        if (!this.across(d, curve, 0, curve.len, bodies.filter((o) => o.hl > 1.2))) {
          A.b = b; A.curve = curve; A.u = 0; c.pulling = true;
          A.brake = clamp((d.speed * d.speed) / (2 * Math.max(2, curve.len)), brake, 13);
          this.cue(c, A);
        }
      }
    }
    const b = A.b;
    if (!A.curve) {
      const g = h.roadGoal(c, r.speed * 1.2, A.way.len - b.s);
      g.accel = Math.max(r.accel, 7); g.grip = Math.max(r.grip, 10);
      g.lane = clamp(b.lat, g.left ?? -4, g.right ?? 4);
      g.speed = Math.min(g.speed, Math.sqrt(2 * brake * Math.max(0, b.s - d.s)) + 1.5);
      const [fx, fz] = yawForward(d.yaw), reach = b.s - d.s + d.hl + 2;
      d.update(dt, g, bodies.filter((o) => o.stop || (o.x - d.x) * fx + (o.z - d.z) * fz - o.hl < reach));
      if (d.arrived) A.still += dt;
    } else {
      const K = A.curve;
      A.u = Math.max(A.u, K.project(d.x, d.z, A.u, 10).s);
      const left = K.len - A.u, [bx, bz] = yawForward(b.yaw), look = clamp(2.5 + d.speed * 0.35, 3, 7), q = K.at(A.u + look), over = Math.max(0, A.u + look - K.len);
      if (this.across(d, K, A.u, Math.min(K.len, A.u + 2 + (d.speed * d.speed) / 16), bodies)) d.halt(dt, 14);
      else {
        const want = left < 0.3 ? 0 : Math.max(1.5, Math.sqrt(2 * A.brake * left)), nimble = d.nimble;
        d.nimble = 2;
        d.steerAt(dt, q.x + bx * over, q.z + bz * over, want, 6, A.brake + 5);
        d.nimble = nimble;
        if (left < 7 && d.speed > 0.3) d.yaw = wrapAngle(d.yaw + clamp(wrapAngle(b.yaw - d.yaw), -1.2 * dt, 1.2 * dt));
      }
      c.pulling = true;
      if (left < 0.5 && d.speed < 1) return this.stop(c, td);
    }
    A.still = Math.abs(d.speed) < 1 ? A.still + dt : 0;
    c.idle = A.still;
    if (A.still > (A.curve ? (A.curve.len - A.u > 6 ? 1.2 : 0.5) : 1.2) || A.t > 12) return this.stop(c, td);
    return true;
  }

  private stop(c: Unit, td: number) {
    this.coming.delete(c); c.pulling = false; c.d.steer = 0;
    if (td < 220) { this.h.park(c); return true; }
    c.d.setPath([]); c.repath = 0;
    return false;
  }

  private drop(c: Unit, rest: number) {
    const A = this.coming.get(c);
    this.coming.delete(c);
    if (A?.curve) c.pulling = false;
    if (c.d.path === A?.way) { c.d.setPath([]); c.repath = 0; }
    if (rest) this.rest.set(c, this.ctx.time + rest);
  }

  private plan(c: Unit, brake: number): Arrival | null {
    const h = this.h, d = c.d, [tx, tz] = h.known;
    if (d.offroad || dist(c.goal[0], c.goal[1], tx, tz) > 6) {
      if (!h.routeTo(c, tx, tz, false)) return null;
      c.goal = [tx, tz];
    }
    const old = d.path;
    if (!old || d.offroad) return null;
    const [fx, fz] = yawForward(d.yaw), q = old.at(d.s + 6);
    if (q.dx * fx + q.dz * fz < 0.5 || Math.abs(d.lateral()) > 8) return null;
    const e = old.at(old.len);
    const off = Math.abs(-(tx - e.x) * e.dz + (tz - e.z) * e.dx);
    const pts = off > 5 && !this.fleeing() ? carryOn(h.roads, old.pts, 16) : old.pts, way = new Path(pts);
    const s = way.project(d.x, d.z, d.s, 20).s, b = this.choose(c, way, s);
    if (!b) return null;
    d.setPath(pts);
    if (d.path) d.s = s;
    return { b, way: d.path!, at: [tx, tz], t: 0, still: 0, curve: null, u: 0, top: 0, brake };
  }

  private choose(c: Unit, way: Path, s: number) {
    const h = this.h, d = c.d, o = way.at(s), lat = -(d.x - o.x) * o.dz + (d.z - o.z) * o.dx, mates: Body[] = [], others: Body[] = [];
    for (const m of h.cars) {
      if (m === c) continue;
      const B = m.mode === 'chase' ? this.coming.get(m)?.b : undefined;
      if (B) mates.push(hullOf(B.x, B.z, B.yaw, m.d.hw, m.d.hl));
      else if (m.mode !== 'chase' || Math.abs(m.d.speed) < 1) mates.push(hullOf(m.d.x, m.d.z, m.d.yaw, m.d.hw, m.d.hl));
    }
    const mid = way.at(Math.max(s, way.len - 25));
    for (const v of this.ctx.services.vehicles.near(mid.x, mid.z, 55)) {
      if (v === c.v || v.owner === 'police' || Math.abs(v.speed) > 8 || (v.size.x < 1 && v.driver === 'none') || Math.abs(v.position.y - c.y) > 4) continue;
      const [fx, fz] = yawForward(v.yaw);
      others.push(hullOf(v.position.x + fx * v.speed, v.position.z + fz * v.speed, v.yaw, v.size.x / 2, v.size.z / 2));
    }
    return findBerth(this.W, { way, s, lat, speed: d.speed, hull: d, level: h.wanted.level, at: h.known, mates, others });
  }

  private across(d: Driver, K: Path, from: number, to: number, bodies: Body[]) {
    for (const o of bodies) {
      if (dist(o.x, o.z, d.x, d.z) > to - from + 12) continue;
      const pad = o.stop ? 0.8 : 0.15;
      for (let k = from + 1; k < to + 1.5; k += 1.5) {
        const q = K.at(Math.min(k, to));
        if (overlap(q.x, q.z, q.dx, q.dz, d.hw + pad, d.hl + pad, o)) return true;
      }
    }
    return false;
  }

  private cue(c: Unit, A: Arrival) {
    const L = this.h.wanted.level, now = this.ctx.time, d = c.d;
    if (now - this.cueAt > 4) { this.cueAt = now; this.sound(L <= 2 ? 'siren_blip' : 'siren_chirp', c, 0.6); }
    if (L < 3 || A.top < 12 || d.speed < 8) return;
    this.sound('screech', c, 0.3);
    const fx = this.ctx.services.fx, [ax, az] = yawForward(d.yaw);
    if (fx) for (const k of [-0.8, 0.8]) fx.burst('smoke', { x: d.x - ax * 1.5 - az * k, y: c.y + 0.2, z: d.z - az * 1.5 + ax * k }, { count: 6, scale: 0.6, color: '#c8c8c8' });
  }


  dismiss() {
    for (const c of this.coming.keys()) c.pulling = false;
    this.coming.clear(); this.sides = new WeakMap();
    for (const c of this.going.keys()) if (!this.h.cars.includes(c)) this.going.delete(c);
    for (const c of this.h.cars) if (!calm(c)) this.begin(c);
  }

  private begin(c: Unit) {
    if (Math.abs(c.d.speed) > 3) { this.done.add(c); return; }
    this.going.set(c, { phase: 'wait', t: 0, ready: 0, exit: null, way: null, still: 0, look: 0, trips: 0, over: false, near: Infinity, slow: 0, tries: 0 });
  }

  holds(c: Unit, dt: number): boolean {
    let G = this.going.size ? this.going.get(c) : undefined;
    if (!G) {
      if (c.mode !== 'leave' || this.done.has(c) || this.h.bust || this.ctx.services.traffic?.info?.(c.v)) return false;
      this.begin(c); G = this.going.get(c);
      if (!G) return false;
    }
    if (!calm(c)) { this.going.delete(c); return false; }
    if (c.v.health <= 0 || c.v.driver !== 'ai') { this.finish(c); return false; }
    if (G.phase === 'wait' || G.phase === 'out') return true;
    const T = this.ctx.services.traffic, info = T?.info?.(c.v);
    G.t += dt;
    if (G.phase === 'join') {
      if (!info) { if (G.t > 1.3) { G.phase = 'out'; G.t = 3; G.look = 1.5; return true; } return false; }
      G.phase = 'away'; G.t = 0; G.look = 1;
      if (!this.send(c, G)) this.finish(c);
      return false;
    }
    if (!info) { this.finish(c); return false; }
    if ((G.look -= dt) > 0) return false;
    G.look = 1;
    const p = this.ctx.services.player.position, d = dist(c.d.x, c.d.z, p.x, p.z);
    G.still = info.waiting === 'blocked' || info.waiting === 'held' ? G.still + 1 : 0;
    if (G.over || !G.exit || dist(c.d.x, c.d.z, G.exit.end[0], G.exit.end[1]) < 50 || G.t > 70 || G.still > 8) {
      if (d < 150 && G.trips < 3 && !G.over && G.still <= 8 && this.send(c, G)) return false;
      takeBack(c, T); this.finish(c);
    }
    return false;
  }

  private finish(c: Unit) {
    this.going.delete(c); this.done.add(c);
    if (c.v.indicator && !this.ctx.services.traffic?.info?.(c.v)) c.v.indicator = null;
  }

  leave(c: Unit, dt: number): boolean {
    const G = this.going.size ? this.going.get(c) : undefined;
    if (!G || G.phase === 'away') return false;
    const h = this.h, d = c.d, S = this.ctx.services;
    G.t += dt;
    if (G.phase === 'wait') {
      d.halt(dt, 6);
      let crew = Infinity;
      for (const o of h.cops) if (o.car === c && (o.state === 'return' || o.state === 'down')) crew = Math.min(crew, dist(o.position.x, o.position.z, d.x, d.z));
      if (crew < Infinity) {
        if (crew < G.near - 2) { G.near = crew; G.slow = 0; } else G.slow += dt;
        if (G.t < 12 || (G.slow < 6 && G.t < 40)) { if (c.age > 15) c.age = 15; return true; }
        for (const o of h.cops) if (o.car === c && o.state === 'return') { o.car = null; o.state = 'leave'; }
      }
      G.ready += dt;
      if (G.ready < 0.4) return true;
      if (G.ready < 5 && this.queued(c)) return true;
      if (!this.setOut(c, G)) { this.finish(c); return false; }
      G.phase = 'out'; G.t = 0;
    }
    if ((!G.way || d.path !== G.way) && !this.setOut(c, G)) { this.finish(c); return false; }
    const way = G.way!, q = way.at(d.s + 5), sn = h.snapStreet(q.x, q.z, 8), road = sn?.edge.road;
    const cruise = clamp((road?.speedLimit || 11) * 0.85, 6, 13);
    const lane = road ? laneOf(road, 1) : 1.5, half = road ? Math.max(1.5, road.width / 2 - d.hw) : 3;
    const g: DriveGoal = { speed: cruise, stopShort: 0, urgent: true, accel: 3.5, grip: 6, lane, left: road && !road.oneway ? Math.min(lane, 0.8) : -half, right: Math.max(half, lane), squeeze: 0 };
    if (G.still > 1 || (d.speed < 5 && this.jammed(c))) g.left = -half;
    d.update(dt, g, h.bodies(c, false));
    G.still = Math.abs(d.speed) < 0.8 ? G.still + dt : Math.max(0, G.still - dt);
    const a = way.at(d.s), b = way.at(d.s + 30), cr = a.dx * b.dz - a.dz * b.dx, lat = d.lateral();
    if (G.phase === 'out') c.v.indicator = G.t < 2.5 && Math.abs(lat - lane) > 0.6 ? (lat > lane ? 'left' : 'right') : Math.abs(cr) < 0.7 ? null : cr > 0 ? 'right' : 'left';

    if (G.phase === 'out' && (G.look -= dt) <= 0) {
      G.look = 0.3;
      const here = h.snapStreet(d.x, d.z, 10), [fx, fz] = yawForward(d.yaw);
      const settled = !!here && Math.abs(fx * here.dx + fz * here.dz) > 0.9 && d.speed > 2 && d.speed < cruise + 4 && !d.shoved && (G.t > 4 || !h.roads.atJunction(here.edge, here.s, 6));
      if (settled && G.t > 1 && S.traffic?.cruise) { G.phase = 'join'; G.t = 0; c.v.indicator = null; }
    }
    if (G.phase === 'out' && G.still > 0.9 && G.tries < 2 && S.traffic?.cruise) { G.tries++; G.phase = 'join'; G.t = 0; G.still = 0; }
    if (G.still > 5 || d.stuck > 5 || G.t > 20 || d.remaining < 20) { this.finish(c); d.setPath([]); c.repath = 0; return false; }
    return true;
  }

  private queued(c: Unit) {
    const [fx, fz] = yawForward(c.d.yaw);
    for (const [o, G] of this.going) {
      if (o === c || G.phase === 'away' || !this.h.cars.includes(o)) continue;
      const [gx, gz] = yawForward(o.d.yaw), ox = o.d.x - c.d.x, oz = o.d.z - c.d.z, al = ox * fx + oz * fz;
      if (gx * fx + gz * fz > 0.5 && al > 0 && al < 16 && Math.abs(-ox * fz + oz * fx) < 3.5 && (G.phase === 'wait' || o.d.speed < 4)) return true;
    }
    return false;
  }
  private jammed(c: Unit) {
    const [fx, fz] = yawForward(c.d.yaw);
    return this.h.cars.some((o) => { if (o === c || Math.abs(o.d.speed) > 1) return false; const ox = o.d.x - c.d.x, oz = o.d.z - c.d.z, al = ox * fx + oz * fz; return al > 0 && al < 14 && Math.abs(-ox * fz + oz * fx) < 2.6; });
  }

  private pick(c: Unit): Exit | null {
    const h = this.h, d = c.d, p = this.ctx.services.player, [fx, fz] = yawForward(d.yaw);
    const s = h.snapStreet(d.x, d.z, 14);
    if (!s || s.dist > s.edge.road.width / 2 + 3) return null;
    const al = fx * s.dx + fz * s.dz;
    if (Math.abs(al) < 0.5) return null;
    const shun: XZ[] = [[p.position.x, p.position.z]];
    if (Math.hypot(p.velocity.x, p.velocity.z) > 4) for (const k of [3, 6, 10, 15]) shun.push([p.position.x + p.velocity.x * k, p.position.z + p.velocity.z * k]);
    const taken = new Set<Edge>();
    for (const [o, G] of this.going) if (o !== c && G.exit) for (const e of G.exit.edges.slice(1)) taken.add(e);
    return wayOut(h.roads, s, al > 0, shun, taken, 300);
  }

  private setOut(c: Unit, G: Leaving) {
    const e = this.pick(c);
    if (!e) return false;
    G.exit = e;
    c.d.recover(); c.d.setPath(smooth(e.pts, 8));
    G.way = c.d.path;
    return !!G.way;
  }

  private send(c: Unit, G: Leaving) {
    const e = this.pick(c), T = this.ctx.services.traffic;
    if (!e || !T) return false;
    G.exit = e; G.trips++; G.over = false;
    void T.driveTo(c.v, e.end[0], e.end[1]).then(() => { if (G.exit === e) G.over = true; });
    return !!T.info?.(c.v);
  }
}
