import { Vector3 } from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { Appearance } from '../../characters/api.ts';
import { bearing, beginClimb, carry, endClimb, uncarry, type Carriage, type Hurt } from '../../characters/entry-rear/pose.ts';
import { bodyAt, type Climb, type Hold } from '../../characters/entry-rear/steps.ts';
import type { RearDoors, RearWay, Vehicle } from '../../vehicles/api.ts';
import type { CarDoor, DoorClimb } from '../nfollow/doorclimb.ts';
import type { Stop } from '../packs/jobs/roads.ts';
import type { Figure, Shift } from '../packs/jobs/shift.ts';
import { cabWay } from './cabway.ts';
import { along, climbOver, dashSeconds, holdsIn, length, pullingUp, rollOn, round, walkPace, type P } from './route.ts';
import { partOf } from '../play-real/jobs/shift.ts';
import { stampLook } from '../play-world/persona.ts';

interface Frame { x: number; y: number; z: number; yaw: number }
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (k: number) => { const t = clamp(k); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const frameOf = (v: Vehicle): Frame => ({ x: v.position.x, y: v.position.y, z: v.position.z, yaw: v.yaw });
function toLocal(F: Frame, x: number, z: number): P { const dx = x - F.x, dz = z - F.z, c = Math.cos(F.yaw), s = Math.sin(F.yaw); return [dx * c - dz * s, dx * s + dz * c]; }
function toWorld(F: Frame, x: number, z: number): XZ { const c = Math.cos(F.yaw), s = Math.sin(F.yaw); return [F.x + x * c + z * s, F.z - x * s + z * c]; }
const strayed = (a: Frame, b: Frame) => Math.hypot(a.x - b.x, a.z - b.z);

export function hurtOf(what: string): Hurt {
  if (/ankle|rollerblade|dancing/.test(what)) return 'leg';
  if (/crammed|10K|overheated/.test(what)) return 'tired';
  return 'side';
}

const APART = 0.8;
const PATIENCE = 2.4;
const FARTHEST = 7;
const SHIFT = 1.6, ROLL = 2.5;
const tmp = new Vector3();

interface Guest {
  f: Figure; c: Carriage; off: boolean;
  home: XZ; met: boolean; early: boolean; think: number; rest: number;
  stop?: () => void;
}

interface Walk { path: P[]; total: number; d: number; speed: number; pace: number }

export function riderLook(shift: Shift<unknown>, look: Appearance) {
  const sh = shift as Shift<unknown> & { casting?(f: null, look: Appearance): { name?: string } | undefined };
  const name = sh.casting?.(null, look)?.name ?? partOf(sh as never, look, 'sit_ground').name;
  return stampLook(look, { name, role: 'patient' }, sh.s.ctx.services.characters);
}

export class RearBoarding {
  private sh: Shift<unknown>;
  private doors: RearDoors | null;
  private guests = new Map<Figure, Guest>();
  private using = 0;
  private linger = 0;
  private allowed = 0; private spent = 0; private owed = 0; private loading = false;
  private holdFor = 0;
  private last = 1 / 30; private kept = 0;
  private repay() { if (this.kept > 0 && this.sh.s.live !== false && !this.sh.closing && this.sh.s.time !== undefined) this.sh.addTime(this.kept); this.kept = 0; }

  constructor(sh: Shift<unknown>) {
    this.sh = sh;
    this.doors = sh.ride.doors?.rear ?? null;
    if (!this.doors) return;
    void this.doors.known;
    let was = 0;
    const loop = () => { if (this.stopped) return; was = 0; sh.stage.animate(1, (k) => { const dt = k - was; was = k; if (dt > 0 && !this.stopped) this.tick(dt); }, loop); };
    loop();
    sh.s.cleanup(() => { if (!sh.root.parent) this.end(); });
  }
  private get v() { return this.sh.ride; }
  get rise() { return this.doors ? 80 : 45; }
  private get way(): RearWay | null { return this.doors?.usable ? this.doors.way : null; }
  private get driving() { return this.sh.s.car === undefined || this.sh.s.car === this.v; }
  private get gone() { const all = this.sh.s.ctx.services.vehicles?.all; return !!all && !all.includes(this.v); }
  private get eager() { const i = this.sh.s.ctx.input; return this.driving && !!i?.value && (i.value('forward') > 0.2 || i.value('back') > 0.2); }

  private guest(f: Figure, what: string, amount: number): Guest {
    let g = this.guests.get(f);
    if (!g) {
      const seed = f.ch.appearance?.seed ?? Math.floor(Math.abs(f.p[0] * 7 + f.p[1] * 13));
      g = { f, c: { hurt: hurtOf(what), side: seed % 2, amount, climb: null, u: 0, grip: null }, off: false, home: [f.p[0], f.p[1]], met: false, early: false, think: 0, rest: 0 };
      this.guests.set(f, g);
    }
    g.c.amount = amount;
    carry(f.ch, g.c);
    return g;
  }
  keeps(f: Figure | null | undefined) { return !!f?.each && this.guests.has(f); }
  private forget(g: Guest) { uncarry(g.c); this.guests.delete(g.f); }
  private drop(g: Guest) { this.forget(g); this.sh.drop(g.f); }

  private put(f: Figure, F: Frame, x: number, y: number, z: number, yaw: number, riding: boolean) {
    const o = f.ch.object;
    f.p = toWorld(F, x, z); f.yaw = F.yaw + yaw;
    if (riding && this.v.object) {
      if (o.parent !== this.v.object) this.v.object.add(o);
      o.position.set(x, y, z); o.rotation.set(0, yaw, 0);
    } else {
      this.unhook(f);
      o.position.set(f.p[0], F.y + y, f.p[1]); o.rotation.set(0, f.yaw, 0);
    }
    f.lift = Math.max(0.06, y);
  }
  private unhook(f: Figure) {
    const o = f.ch.object;
    if (o.parent === this.sh.root || !o.parent) return;
    o.getWorldPosition(tmp);
    this.sh.root.add(o);
    o.position.copy(tmp); o.rotation.set(0, f.yaw, 0);
  }
  private groundAt(F: Frame, x: number, z: number) { return this.sh.s.ground(toWorld(F, x, z)).y - F.y; }
  private turn(f: Figure, to: number, dt: number, rate = 7) { f.yaw += clamp(wrapAngle(to - f.yaw), -rate * dt, rate * dt); f.ch.object.rotation.y = f.yaw; }
  private gait(f: Figure, speed: number) { f.anim = speed > 0.05 ? 'walk' : 'idle'; f.ch.play(f.anim, speed > 0.05 ? speed : undefined); }
  private blocked(q: XZ) { return !!this.sh.s.sites?.blocked?.(q, 0.3); }

  private take(f: Figure, step: (dt: number) => void) {
    f.callOff(); f.goal = undefined; f.carried = true; f.watch(null);
    f.each = step;
  }
  private release(f: Figure) { this.unhook(f); f.each = undefined; f.carried = false; f.lift = 0; f.place(); }

  private open() { this.using++; this.doors?.hold(true); }
  private done(hurry = false) {
    this.using = Math.max(0, this.using - 1);
    if (hurry && !this.using) { this.linger = 0; this.doors?.slam(); } else this.linger = 0.1;
  }

  wait(f: Figure, what: string, stop: Stop, far: number) {
    if (!this.doors || (far > 100 && !this.guests.get(f)?.early)) return;
    const g = this.guest(f, what, 1);
    if (f.anim === 'sit_ground' || f.each) return;
    if (!g.met && far < 90 && !f.goal && f.anim === 'wave') {
      g.met = true;
      const to = this.kerb(f.p, stop);
      if (to) { g.home = to; f.walk(() => to, 1.6, () => { f.face(this.sh.here); f.play('wave'); }); }
    }
    if (far > 50 && !g.early) return;
    if ((g.think -= this.last) > 0) return;
    const dt = 0.2 - g.think;
    g.think = 0.2; g.rest -= dt;
    const v = this.v, F = frameOf(v), at = toLocal(F, stop.lane[0], stop.lane[1]);
    const coming = far < 45 && this.driving && !this.loading && pullingUp(at, v.speed) && !!this.way;
    const [x, z] = toLocal(F, f.p[0], f.p[1]), clear = v.size.x / 2 + 1.3, ahead = v.speed < 0 ? z : -z;
    if (g.early && Math.abs(v.speed) > 2 && Math.abs(x) < clear - 0.4 && ahead > -v.size.z / 2 && ahead < 25) {
      const to = toWorld(F, (x >= 0 ? 1 : -1) * (clear + 0.5), z);
      g.rest = 1;
      f.walk(() => to, 2.2, () => f.face(this.sh.here));
      return;
    }
    if (!coming) {
      if (g.early) { g.early = false; g.rest = 1; this.goHome(g); }
      return;
    }
    if (g.rest > 0) return;
    const to = this.meeting(f.p, F, far);
    if (!to) return;
    if (g.early && f.goal && gap(f.goal(), to) < 1.2) return;
    if (gap(f.p, to) < 0.8) { g.early = true; return; }
    g.early = true;
    f.walk(() => to, walkPace(gap(f.p, to)), () => f.face(this.sh.here));
  }

  private meeting(p: XZ, F: Frame, far: number): XZ | null {
    const v = this.v, w = this.doors?.way;
    if (!w) return null;
    const [x] = toLocal(F, p[0], p[1]), side = x >= 0 ? 1 : -1, dir = v.speed < -0.5 ? 1 : -1;
    const on = dir * rollOn(v.speed, far), out = v.size.x / 2 + 1.3;
    const z = w.z + 1 + on;
    for (const k of [1, 0.5]) {
      const q = toWorld(F, side * mix(Math.max(out, Math.abs(x)), out, k), z);
      if (!this.blocked(q) && this.sh.s.sites?.clearLine?.(p, q) !== false && !this.sh.s.sites?.fenced?.(p, q)) return q;
    }
    return null;
  }

  private goHome(g: Guest) {
    const f = g.f, to = g.home;
    if (gap(f.p, to) < 0.8) { f.goal = f.arrive = undefined; f.play('idle'); f.face(this.sh.here); return; }
    f.walk(() => to, 1.5, () => f.face(this.sh.here));
    if (!this.gone) f.around(this.v);
  }

  private kerb(p: XZ, stop: Stop): XZ | null {
    const sites = this.sh.s.sites, d = gap(p, stop.lane);
    if (!sites?.onRoadway || d < 3 || sites.onRoadway(p)) return null;
    const F: Frame = { x: stop.lane[0], y: 0, z: stop.lane[1], yaw: stop.yaw }, aim = toWorld(F, 0, 3.5);
    const L = gap(p, aim);
    let best: XZ | null = null;
    for (let s = 0.5; s <= Math.min(5, L - 2); s += 0.5) {
      const q: XZ = [mix(p[0], aim[0], s / L), mix(p[1], aim[1], s / L)];
      if (sites.onRoadway(q) || sites.blocked(q, 0.4)) break;
      best = q;
    }
    return best && gap(p, best) >= 1 && sites.clearLine(p, best) ? best : null;
  }

  charged(dt: number) {
    if (!this.loading) return dt;
    const free = clamp(this.spent + dt - this.allowed, 0, dt);
    this.spent += dt; this.owed += free;
    if (this.owed > 0 && this.sh.time < 1) this.sh.addTime(this.refund());
    return dt - free;
  }
  refund() { const t = this.owed; this.owed = 0; return t; }
  private settle() { this.loading = false; const t = this.refund(); if (t > 0 && this.sh.s.time !== undefined) this.sh.addTime(t); }

  private walkTo(f: Figure, F: Frame, foot: P, tail: number): Walk {
    const v = this.v, start = toLocal(F, f.p[0], f.p[1]);
    const before: P = [foot[0] + clamp((start[0] - foot[0]) * 0.4, -0.7, 0.7), foot[1] + 0.3];
    const path = tail < 0 ? round(start, foot, v.size.x / 2, v.size.z / 2) : start[1] > before[1] - 0.1 ? [start, foot] : [...round(start, before, v.size.x / 2, tail), foot];
    const total = length(path);
    return { path, total, d: 0, speed: f.anim === 'walk' ? 1.6 : 1, pace: walkPace(total) };
  }
  private stride(g: Guest, W: Walk, F: Frame, face: number, dt: number) {
    const f = g.f, at: P = [0, 0], ahead: P = [0, 0];
    W.speed = Math.min(W.pace, W.speed + 5 * dt, 1.2 + (W.total - W.d) * 3);
    W.d = Math.min(W.total, W.d + W.speed * (0.92 + 0.16 * bearing(f.ch, g.c)) * dt);
    along(W.path, W.d, at); along(W.path, W.d + 0.6, ahead);
    const p = toWorld(F, at[0], at[1]), q = toWorld(F, ahead[0], ahead[1]);
    f.p = p;
    this.turn(f, W.total - W.d > 0.6 ? yawFromDir(q[0] - p[0], q[1] - p[1]) : face, dt, 8);
    f.lift = 0; f.place();
    if (W.d < W.total) { this.gait(f, W.speed); return false; }
    this.gait(f, 0);
    return true;
  }
  private begin(from: XZ) {
    const old = toWorld(frameOf(this.v), 0, this.v.size.z / 2 + 0.6);
    this.allowed = dashSeconds(gap(from, old)); this.spent = this.owed = 0; this.loading = true;
  }
  private balk(g: Guest, balk?: () => void) {
    const f = g.f;
    g.stop = undefined; g.early = false; g.rest = 1.5;
    if (g.c.climb) endClimb(f.ch, g.c);
    this.release(f); this.gait(f, 0);
    this.settle();
    if (g.off) { this.sh.dismiss(f, 'idle', 1); return; }
    balk?.();
    this.goHome(g);
  }

  board(f: Figure, what: string, from: XZ, done: () => void, balk?: () => void): boolean {
    if (!this.doors) return false;
    const w = this.way, v = this.v, F = frameOf(v);
    if (!w) return this.boardCab(f, what, from, done, balk);
    const g = this.guest(f, what, 1), x = 0.12, holds = holdsIn(w, this.groundAt(F, x, w.z + 0.7)), foot: P = [x, holds[0][0]];
    const tail = Math.max(v.size.z / 2, w.z + 0.3);
    let W = this.walkTo(f, F, foot, tail), G = F;
    if (W.total / W.pace > FARTHEST) return false;
    this.begin(from);
    g.early = false;
    let slip: P = [0, 0], opened = false, waited = 0, stage = 0, inside = 0, back = false, rush = 1, loose = false;
    const climb = climbOver(w, holds, true, 1 - g.c.side), B: Hold = { f: 0, y: 0 };
    const seat = this.sh.s.ctx.services.characters?.seatOffset?.('sit')?.y ?? 0.45;
    const end = holds[holds.length - 1][0];
    const shut = (hurry = false) => { if (opened) { opened = false; this.done(hurry); } };
    const quit = () => { shut(true); this.balk(g, balk); };
    const aboard = () => {
      this.loading = false; g.stop = undefined;
      if (g.off) { this.owed = 0; shut(); this.drop(g); return; }
      done();
    };
    g.stop = () => { if (stage < 2) { shut(true); g.stop = undefined; this.release(f); this.gait(f, 0); } };
    this.take(f, (dt) => {
      const now = frameOf(v);
      carry(f.ch, g.c);
      if (this.gone) { shut(); if (stage < 3) { if (balk) quit(); else { aboard(); this.drop(g); } } else this.drop(g); return; }
      const moved = strayed(G, now) > SHIFT || (Math.abs(v.speed) > ROLL && this.spent > 0.6);
      if (stage < 2) {
        if (moved && balk) { quit(); return; }
        if (!this.doors!.usable) {
          shut(true); this.settle(); g.stop = undefined; this.release(f);
          if (g.off) this.sh.dismiss(f, 'idle', 1);
          else if (!this.boardCab(f, what, from, done, balk)) { this.forget(g); done(); }
          return;
        }
        if (!opened && (W.total - W.d) / W.pace < 1.8) { opened = true; this.open(); }
      }
      if (stage === 0) {
        if (strayed(G, now) > 0.25 || (this.spent < 0.6 && strayed(G, now) > 0.02)) { const s = W.speed; G = now; W = this.walkTo(f, now, foot, tail); W.speed = s; }
        if (!this.stride(g, W, G, now.yaw, dt)) return;
        stage = 1;
      }
      if (stage === 1) {
        waited += dt;
        this.turn(f, now.yaw, dt, 10);
        if (this.doors!.open < 0.6) {
          if (waited < 1.5) return;
          shut(true); this.settle(); g.stop = undefined; this.release(f);
          if (!this.boardCab(f, what, from, done, balk)) { this.forget(g); done(); }
          return;
        }
        if (Math.abs(wrapAngle(now.yaw - f.yaw)) > 0.8 && waited < 0.25) return;
        G = now;
        const here = toLocal(now, f.p[0], f.p[1]); slip = [here[0] - foot[0], here[1] - foot[1]];
        this.climb(g, climb, now, w, 1);
        stage = 2;
      }
      if (stage === 2) {
        if (!back && rush === 1 && (strayed(G, now) > 0.8 || Math.abs(v.speed) > ROLL)) {
          g.c.grip = null; rush = 2.2;
          if (g.c.u < 0.4 && balk) { back = true; loose = true; }
        }
        if (!loose) G = now;
        g.c.u = clamp(g.c.u + ((back ? -1 : 1) * dt * rush) / climb.seconds);
        bodyAt(climb, g.c.u, B);
        const yaw = wrapAngle(f.yaw - G.yaw);
        const left = 1 - ease(g.c.u / 0.4);
        this.put(f, G, x + slip[0] * left, B.y, holds[0][0] - B.f + slip[1] * left, yaw - clamp(yaw, -12 * dt, 12 * dt), !loose);
        if (back) { if (g.c.u <= 0) quit(); return; }
        if (g.c.u < 1) return;
        stage = 3;
        aboard();
        return;
      }
      inside += dt;
      const k = ease(inside / 0.8), off = Math.abs(v.speed) > 1 || this.eager;
      if (inside > 0.2 && g.c.climb) { f.play('sit'); endClimb(f.ch, g.c); }
      if (stage === 3 && (inside > 0.4 || off)) { stage = 4; shut(off); }
      else if (off && !this.using) this.doors!.slam();
      this.put(f, now, mix(x, w.bench.x, k), mix(w.floor, w.bench.y - seat, k), mix(end, w.bench.z, k), w.bench.yaw * k, true);
      if ((stage === 4 && this.doors!.open <= 0.02) || inside > 5 || (inside > 0.5 && !this.doors!.usable)) { shut(); this.drop(g); }
    });
    return true;
  }

  private climb(g: Guest, climb: Climb, F: Frame, w: RearWay, hand: number) {
    g.c.climb = climb; g.c.u = 0;
    const bar = toWorld(F, w.half - 0.03, w.z - 0.24);
    g.c.grip = { x: bar[0], y: F.y + w.floor + 0.95, z: bar[1], hand };
    beginClimb(g.f.ch, g.c);
  }

  private cab() { return cabWay(this.sh.s.ctx, this.v, (q) => this.blocked(q)); }

  private boardCab(f: Figure, what: string, from: XZ, done: () => void, balk?: () => void): boolean {
    const v = this.v, door = this.cab();
    if (!door) return false;
    const F = frameOf(v), W = this.walkTo(f, F, toLocal(F, door.at.x, door.at.z), -1);
    if (W.total / W.pace > FARTHEST) return false;
    const g = this.guest(f, what, 1);
    this.begin(from);
    g.early = false;
    g.stop = () => { g.stop = undefined; this.release(f); this.gait(f, 0); };
    const aboard = () => {
      this.loading = false; g.stop = undefined;
      this.forget(g); f.each = undefined; f.carried = false;
      if (g.off) { this.owed = 0; this.sh.drop(f); return; }
      done();
    };
    this.take(f, (dt) => {
      carry(f.ch, g.c);
      const now = frameOf(v);
      if (balk && (this.gone || strayed(F, now) > SHIFT || (Math.abs(v.speed) > ROLL && this.spent > 0.6))) { this.balk(g, balk); return; }
      if (!this.stride(g, W, F, now.yaw, dt)) return;
      uncarry(g.c); g.stop = undefined;
      const c = (this.cab() ?? door).climb(f.ch, false);
      if (!c) { aboard(); return; }
      this.through(f, c, 'car_enter', aboard);
    });
    return true;
  }

  private through(f: Figure, c: DoorClimb, anim: 'car_enter' | 'car_exit', then: () => void, rate = () => 1.2) {
    const v = this.v, tick = f.tick;
    f.lift = 0.06; f.anim = anim; f.carried = true; f.each = () => {};
    f.tick = (dt) => {
      f.p = [v.position.x, v.position.z];
      if (!c.update(dt * rate()) && !this.gone) return;
      f.tick = tick;
      c.end();
      then();
    };
  }

  alight(people: { look: Appearance; what: string }[], toward: XZ, out: (f: Figure, i: number) => void): boolean {
    if (!this.doors || !people.length) return false;
    const w = this.way, v = this.v;
    if (!w) return this.alightCab(people, out);
    const F = frameOf(v), side = toLocal(F, toward[0], toward[1])[0] >= 0 ? 1 : -1;
    const holds = holdsIn(w, this.groundAt(F, 0, w.z + 0.7)).reverse();
    this.open();
    this.holdFor = PATIENCE;
    let left = people.length, hurried = false, free = true, still = Math.abs(v.speed) < 0.6;
    const finish = () => { if (--left === 0) { this.holdFor = 0; this.done(hurried); } };
    people.forEach((who, i) => {
      const x = 0.12 + (i % 2 ? -0.25 : 0.15) * side;
      const deep = Math.max(w.front + 0.5, holds[0][0] - 0.35 - i * 0.6);
      const f = this.sh.person(toWorld(F, x, deep), F.yaw + Math.PI, riderLook(this.sh, who.look));
      if (!f) { finish(); return; }
      const g = this.guest(f, who.what, 0.35), climb = climbOver(w, holds, false, 1 - g.c.side), B: Hold = { f: 0, y: 0 };
      g.c.room = w.top - w.floor;
      let t = -i * APART, z = deep, stage = 0, rush = 1, G: Frame = F, riding = true, back = false, stays = false;
      this.put(f, F, x, w.floor, z, Math.PI, true);
      const stay = () => { if (!stays) { stays = true; hurried = true; finish(); } };
      this.take(f, (dt) => {
        carry(f.ch, g.c);
        if (this.gone) { if (!stays) finish(); this.drop(g); return; }
        if (this.eager) hurried = true;
        const pace = hurried ? 1.6 : 1;
        t += dt * pace;
        const held = this.holdFor > 0 || !!this.sh.closing;
        if (!still && (Math.abs(v.speed) < 0.6 || !held)) { still = true; Object.assign(F, frameOf(v)); }
        const moved = still && (Math.abs(v.speed) > 1.5 || strayed(F, frameOf(v)) > 1);
        if (riding) G = frameOf(v);
        if (stays) {
          this.put(f, G, x, w.floor, z, Math.PI, true);
          if (this.doors!.open <= 0.02 || !this.doors!.usable || Math.abs(v.speed) > 8 || t > 8) this.drop(g);
          return;
        }
        if (stage === 0) {
          if (moved || t > 5 || !this.doors!.usable) { stay(); return; }
          this.put(f, G, x, w.floor, z, Math.PI, true);
          if (t < 0 || !still || this.doors!.open < 0.6) return;
          if (z < holds[0][0] - 0.02) { z = Math.min(holds[0][0], z + 1.6 * pace * dt); this.gait(f, 1.6); this.put(f, G, x, w.floor, z, Math.PI, true); return; }
          if (!free && t < 0.6) { this.gait(f, 0); return; }
          free = false;
          this.gait(f, 0);
          this.climb(g, climb, G, w, 0);
          stage = 1;
        }
        if (moved && riding && !back) {
          g.c.grip = null; rush = 2.2; hurried = true;
          if (g.c.u < 0.3) back = true; else riding = false;
        }
        g.c.u = clamp(g.c.u + ((back ? -1 : 1) * dt * Math.max(rush, pace)) / climb.seconds);
        if (g.c.u > 0.5) free = true;
        bodyAt(climb, g.c.u, B);
        this.put(f, G, x, B.y, holds[0][0] + B.f, Math.PI, riding);
        if (back) { if (g.c.u <= 0) { f.play('idle'); endClimb(f.ch, g.c); z = holds[0][0]; free = true; stay(); } return; }
        if (g.c.u < 1) return;
        free = true; g.c.room = 0;
        f.play('idle'); endClimb(f.ch, g.c);
        this.release(f);
        finish();
        if (g.off) this.sh.dismiss(f, 'idle', 1); else out(f, i);
      });
    });
    return true;
  }

  private alightCab(people: { look: Appearance; what: string }[], out: (f: Figure, i: number) => void): boolean {
    const v = this.v, F = frameOf(v);
    let door: CarDoor | null = this.cab();
    if (!door) return false;
    this.holdFor = PATIENCE;
    let i = 0;
    const next = (): boolean => {
      door = i ? this.cab() : door;
      if (i >= people.length || !door || this.gone || strayed(F, frameOf(v)) > 1.5) { this.holdFor = 0; return false; }
      const n = i++, at: XZ = [door.at.x, door.at.z], f = this.sh.person(at, v.yaw, riderLook(this.sh, people[n].look));
      const c = f && door.climb(f.ch, true);
      if (!f || !c) { this.sh.drop(f); this.holdFor = 0; return false; }
      const g = this.guest(f, people[n].what, 0.35);
      uncarry(g.c);
      this.through(f, c, 'car_exit', () => {
        f.p = at; f.yaw = v.yaw; f.play('idle');
        this.release(f); f.ch.update(0);
        if (g.off) this.sh.dismiss(f, 'idle', 1); else out(f, n);
        next();
      }, () => (this.eager ? 1.6 : 1.2));
      return true;
    };
    return next();
  }

  tick(dt: number) {
    if (!this.doors) return;
    const v = this.v, s = this.sh.s;
    this.last = dt;
    if (this.using > 0) this.doors.hold(true);
    else if (this.linger > 0 && (this.linger -= dt) <= 0) this.doors.hold(false);
    if (this.loading && s.live !== false && !this.driving) { this.charged(dt); if (!this.gone) this.sh.still(dt); }
    if (this.holdFor > 0) {
      this.holdFor -= dt;
      if (s.live !== false && this.driving && !this.sh.closing && Math.abs(v.speed) < 8) {
        this.sh.still(dt);
        if (this.eager) this.kept += dt;
      }
      if (this.holdFor <= 0) this.repay();
    } else if (this.kept > 0) this.repay();
    for (const g of this.guests.values()) {
      if (!this.sh.stage.figs.has(g.f)) this.forget(g);
      else if (!g.f.each) carry(g.f.ch, g.c);
    }
  }

  callOff() {
    for (const g of this.guests.values()) { g.off = true; g.early = false; g.stop?.(); }
    this.loading = false; this.owed = 0; this.holdFor = 0;
    if (!this.using) { this.linger = 0; this.doors?.hold(false); }
  }

  private stopped = false;
  stop() {
    for (const g of [...this.guests.values()]) if (!g.f.each && !g.f.carried) this.forget(g);
    if (this.guests.size || this.using > 0 || this.linger > 0) return false;
    this.stopped = true; this.end();
    return true;
  }

  private end() {
    if (this.using > 0 || this.linger > 0) this.doors?.hold(false);
    this.using = 0; this.linger = 0;
    for (const g of [...this.guests.values()]) this.forget(g);
  }
}
