import type { XZ } from '../../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../../core/geo.ts';
import type { Ctx } from '../../../../../core/types.ts';
import '../../../../pedestrians/api.ts';
import '../../../../traffic/api.ts';
import type { Vehicle, VehicleKind } from '../../../../vehicles/api.ts';
import { dist, type Path } from '../../../graph.ts';
import { at, local } from '../../../packs/jobs/roads.ts';
import { clamp, mix, toward } from '../../../packs/jobs/rules.ts';
import type { DriveStyle } from '../api.ts';
import type { DriveOpts, Driver } from '../contract.ts';
import { Breakout } from '../standoff/breakout.ts';
import { Lanes, Line, type Pose, type Proj } from './line.ts';
import { plans } from './plan.ts';
import { routesIn, type Chart } from './routes.ts';

const A: Pose = { x: 0, z: 0, dx: 0, dz: -1 }, Q: Proj = { s: 0, o: 0, d: 0 };
const SCENERY = 2 | 32;
const SPEC: Partial<Record<VehicleKind, [number, number, number]>> = {
  sedan: [5.6, 12, 14], hatchback: [5.3, 12, 14], suv: [4.9, 11.5, 13], pickup: [5, 11, 12.5], van: [3.8, 10.5, 12], sports: [8, 14, 17], police: [6.5, 13, 15.5],
};

interface Thing { s: number; o: number; v: number; vo: number; hw: number; hl: number; kind: 'car' | 'parked' | 'foe' | 'wall' | 'person'; ref: unknown }

const laneCache = new WeakMap<object, Lanes | null>();
function lanesOf(ctx: Ctx) {
  const w = ctx.services.world;
  if (!w) return null;
  let l = laneCache.get(w);
  if (l === undefined) { const c = w.carriageways?.(); laneCache.set(w, (l = c ? new Lanes(c) : null)); }
  return l;
}

const driving = new WeakMap<Vehicle, Wheel>(), watched = new WeakSet<object>();
function watch(ctx: Ctx, w: Wheel) {
  driving.set(w.v, w);
  if (!ctx.events || watched.has(ctx.events)) return;
  watched.add(ctx.events);
  ctx.events.on('vehicle:exit', () => { for (const v of ctx.services.vehicles?.all ?? []) driving.get(v)?.idle(); });
}

export class Wheel implements Driver {
  readonly v: Vehicle;
  readonly ctx: Ctx;
  path: Path | null = null;
  s = 0; speed = 10; skill = 0.7; arrived = false; final = false;
  state: Driver['state'] = 'parked';

    lean = 0;
    push = 1; nerve = 1;
    slam = false;
    signal: 'left' | 'right' | 'hazard' | null = null;
    opening = 0;
    blocks: XZ[] = [];
    stuck = 0;
    spins = 0;
    chased = false;
    since = 0;
  style: DriveStyle = 'direct';
  goal: XZ | null = null;
  line: Line | null = null;
    ls = 0; lo = 0;
    foe: Thing | null = null;

  private chaser: () => XZ;
  private rng: () => number;
  private calm = false; private held = false; private roaming = false; private resume = false;
  private hw: number; private hl: number; private acc: number; private brk: number; private grip: number;
  private things: Thing[] = [];
  private want = 0; private aim = 0; private keep = 0; private scan = 0; private steer = 0; private gain = 1; private asked = 0;
  private kv = 0; private lastYaw = 0; private rate = 0;
  private back = 0; private backSteer = 0; private fwd = 0; private tries = 0; private turning = 0; private turnDir = 0;
  private markS = 0; private markT = 0; private replan = 0; private lost = 0; private braking = 0; private waited = 0;
  private wall = Infinity; private feel = 0; private gate = -1; private gateT = 0; private shaken = 0; private side = 0;
  private blocked = false; private cap = 0; private slip = 0; private guard = false; private spun = false;

  constructor(ctx: Ctx, v: Vehicle, chaser: () => XZ) {
    this.ctx = ctx; this.v = v; this.chaser = chaser;
    this.rng = ctx.rng?.(`pursuit-drive-${v.id ?? 0}`) ?? Math.random;
    this.hw = clamp((v.size?.x || 1.9) / 2, 0.8, 1.3); this.hl = clamp((v.size?.z || 4.5) / 2, 1.8, 3.2);
    [this.acc, this.brk, this.grip] = SPEC[v.kind] ?? SPEC.sedan!;
  }
  get at(): XZ { return at(this.v.position); }
  get left() { return this.path ? Math.max(0, this.path.length - this.s) : 0; }
  get routed() { return !!this.path && !!this.line; }
  get chart(): Chart | null { return routesIn(this.ctx.data); }
  get recovering() { return this.out.on || this.turning > 0 || this.back > 0 || this.stuck > 1.5; }
  ahead(d: number): XZ { return this.path && this.routed ? this.path.sample(this.s + d).at : local(this.at, this.v.yaw, d); }

  go(path: Path | null, o: DriveOpts = {}) {
    this.final = !!o.final && !!path; this.calm = !!o.calm; this.arrived = false; this.roaming = !path;
    this.goal = this.final && path ? path.points[path.points.length - 1].at : null;
    if (path) this.chart?.adopt(path, this.style);
    const known = path && plans.get(path);
    if (known) this.style = known.style;
    if (this.calm || !path) { this.chased = false; this.blocks = []; this.opening = 0; }
    this.clearLevers();
    this.state = 'drive'; this.v.indicator = null; this.stuck = 0; this.tries = 0; this.waited = 0;
    this.ctx.services.traffic?.release?.(this.v);
    if (!this.guard) { this.guard = true; this.ctx.services.vehicles?.setDamageRules?.(this.v, { floor: 10, scale: 0.3 }); }
    watch(this.ctx, this);
    this.path = path;
    if (path) this.s = path.project(this.at, 0, 250).s;
    if (this.held) { this.resume = true; return; }
    this.take(path);
  }

  idle() { if (this.state === 'drive' && !this.held && !this.v.kinematic) this.v.control(0, 0, 0.6); }

  clearLevers() { this.lean = 0; this.push = 1; this.nerve = 1; this.slam = false; this.signal = null; }

  private take(path: Path | null, uturn = 250, fixed = false) {
    const v = this.v, p = this.at, C = this.chart;
    v.driver = 'ai';
    if (!path) path = C?.escape(p, v.yaw, this.chaser(), this.style, 600, this.rng, { avoid: this.blocks[0] }) ?? null;
    else if (C && !fixed) {
      const pr = path.project(p, 0, 300), q = path.sample(pr.s + 8), dot = -q.dx * Math.sin(v.yaw) - q.dz * Math.cos(v.yaw);
      const end = path.points[path.points.length - 1].at;
      if (dot < -0.3 || pr.d > (this.final ? 14 : 8)) {
        const alt = this.final ? C.onward(p, v.yaw, this.goal ?? end, this.style, { uturn, avoid: this.blocks }) ?? C.onward(p, v.yaw, this.goal ?? end, this.style, { uturn })
          : C.escape(p, v.yaw, this.chaser(), this.style, Math.max(400, path.length - pr.s), this.rng, { avoid: this.blocks[0] });
        if (alt && (!this.final || alt.length < (path.length - pr.s) * 1.6 + 250 || pr.d > 14)) path = alt;
      }
    }
    this.path = path;
    if (!path) { this.line = null; this.replan = 2; return; }
    let pr = path.project(p, 0, 300);
    if (pr.d > 20) pr = path.project(p);
    const net = C && !C.net.empty ? C.net : null;
    this.line = new Line(path, this.hw, net, lanesOf(this.ctx), pr.d > 10 && pr.s < 5 ? p : undefined);
    const L = this.line, guess = L.fromPath(pr.s);
    L.project(p[0], p[1], guess - 60, guess + 40, Q);
    this.ls = Q.s; this.lo = Q.o; this.s = pr.s;
    const i = L.i(this.ls);
    this.want = this.aim = clamp(this.lo, L.lo[i] - 1, L.hi[i] + 1);
    this.keep = 0; this.scan = 0; this.dodgeT = 0; this.markS = this.ls; this.markT = 0; this.lost = 0; this.gate = -1; this.gateT = 0; this.things.length = 0; this.foe = null;
    this.lastYaw = v.yaw; this.kv = v.speed;
  }

  hold(on: boolean) {
    if (on === this.held) return;
    this.held = on;
    if (on) { this.out.stop(); this.back = this.fwd = this.turning = 0; this.slip = 0; this.clearLevers(); this.opening = 0; return; }
    this.resume = true;
  }

  private regain() {
    this.resume = false; this.spins++;
    const v = this.v, p = this.at, C = this.chart;
    this.steer = 0; this.rate = 0; this.stuck = 0; this.jam = 0; this.tries = 0; this.shaken = 0.6; this.back = this.fwd = this.turning = 0;
    if (v.health < 10) v.health = 10;
    if (!C) { this.take(this.path); return; }

    let yaw = v.yaw;
    if (this.path) {
      const q = this.path.sample(this.s + 5), dot = -q.dx * Math.sin(yaw) - q.dz * Math.cos(yaw);
      if (dot > -0.5) yaw = yawFromDir(q.dx, q.dz);
    }
    const c = this.chaser(), rx = c[0] - p[0], rz = c[1] - p[1], fore = -rx * Math.sin(yaw) - rz * Math.cos(yaw), lat = rx * Math.cos(yaw) - rz * Math.sin(yaw);
    if (fore > 0 && fore < 9 && Math.abs(lat) < 2 && Math.cos(yaw - v.yaw) < 0.7 && this.way(yaw + Math.PI, 3000, true)) return;
    if (this.final && this.goal && this.foeNear(25)) {
      const loop = C.onward(p, yaw, this.goal, this.style, { uturn: 5000, avoid: this.blocks });
      if (loop && loop.length < this.left + 450) { this.stuck = 0; this.waited = 0; this.take(loop, 900, true); return; }
    }
    this.way(yaw, 900, false);
  }

  halt() {
    if (this.state === 'still' || this.state === 'halt') return;
    const v = this.v, spun = this.held;
    this.held = false; this.resume = false; this.out.stop(); this.clearLevers(); this.opening = 0; this.chased = false;
    v.indicator = 'hazard';
    if (this.state === 'parked' || (Math.abs(v.speed) < 1 && !spun)) { this.settle(); return; }
    this.state = 'halt'; this.braking = 4.5; this.spun = spun;
    if (v.kinematic) this.kv = v.speed;
  }
  private settle() {
    const v = this.v;
    this.ctx.services.traffic?.release?.(v);
    v.driver = 'ai';
    if (v.kinematic) { const sp = clamp(v.speed, 0, 12); v.setKinematic(false); if (sp > 0.5) v.place(v.position.x, v.position.y + 0.05, v.position.z, v.yaw, sp); }
    v.control(0, 0, 1); v.indicator = 'hazard';
    driving.delete(v);
    this.state = 'still';
  }

  tick(dt: number) {
    if (dt <= 0) return;
    const v = this.v;
    if (this.state === 'halt') {
      this.braking -= dt;
      const body = v.body?.isValid() && v.body.isDynamic() ? v.body : null, spin = body ? Math.abs(body.angvel().y) : 0;
      if (v.kinematic) this.roll(dt, 0, 7, 0);
      else if (!(this.spun && spin > 1.2 && this.braking > 3)) v.control(0, 0, 0.75);
      if (this.braking <= 0 || (Math.abs(v.speed) < 0.8 && spin < 0.8)) this.settle();
      return;
    }
    if (this.state !== 'drive') return;
    if (this.held) { if (this.path) this.s = this.path.project(this.at, Math.max(0, this.s - 40), this.s + 80).s; return; }
    if (this.resume) this.regain();
    this.replan -= dt;
    if (this.chased && (this.since += dt) > 1) { this.chased = false; this.opening = 0; this.blocks = []; this.clearLevers(); }
    if (!this.line) {
      if (this.replan <= 0) this.take(this.path);
      if (!this.line) { if (!v.kinematic) v.control(0, 0, 1); return; }
    }
    const L = this.line!;
    const me = this.ctx.services.player?.position, far = me ? Math.hypot(me.x - v.position.x, me.z - v.position.z) : 999;
    this.mode(dt, far);

    L.project(v.position.x, v.position.z, this.ls - 15, this.ls + 30, Q);
    this.ls = Q.s; this.lo = Q.o;
    const off = Q.d;
    this.s = this.ls >= L.len - 1 ? L.path.length : L.toPath(this.ls);
    const sp = v.speed;
    this.rate += (clamp(wrapAngle(v.yaw - this.lastYaw) / dt, -4, 4) - this.rate) * Math.min(1, dt * 12);
    this.lastYaw = v.yaw;
    if (v.health < 8) v.health = 8;
    if (!v.kinematic && this.stuck > 2 && this.ctx.services.vehicles?.status?.(v).flipped) { v.recover?.(); this.stuck = 0; }

    const left = L.len - this.ls;
    if (this.arrived) { this.move(dt, 0, 6); return; }
    if (this.final && (left < 4 || (left < 22 && this.waited > 2.5) || (this.goal && dist(this.at, this.goal) < 6))) { this.arrived = true; this.move(dt, 0, 6); return; }
    if (!this.final && left < 90 && this.replan <= 0 && (this.roaming || !this.chased)) {
      this.replan = 2;
      const C = this.chart, next = C?.extend(L.path, this.s, this.chaser(), this.style, 600, this.rng);
      if (next) { this.take(next); return; }
    }
    if (!this.final && left < 6) { this.arrived = true; return; }

    if ((this.scan -= dt) <= 0) {
      this.scan = far > 250 ? 0.5 : 0.12;
      if (far < 260) { this.look(); this.choose(); } else { this.things.length = 0; this.foe = null; this.want = L.home[L.i(this.ls + 10)]; }
    }
    this.shaken -= dt;

    const k = this.skill, hard = !this.calm;
    const lat = this.calm ? 3 : Math.min(this.grip * 0.7, mix(5.5, 7.5, k) * this.nerve);
    const dec = this.calm ? 3 : mix(5.5, 7, k);
    let want = Math.max(0, this.speed);
    const top = v.topSpeed || 45;
    want = Math.min(want, top * 0.95);
    const reach = Math.min(140, 20 + (sp * sp) / (2 * dec));
    for (let i = L.i(this.ls), e = L.i(this.ls + reach); i <= e; i++) {
      const c = Math.abs(L.k[i]);
      if (c < 0.004) continue;
      const vc = Math.max(this.calm ? 4 : 6.5, Math.sqrt(lat / c)), d = Math.max(0, i * L.gap - this.ls - 2);
      const lim = Math.sqrt(vc * vc + 2 * dec * d);
      if (lim < want) want = lim;
    }
    if (this.final || left < 60) want = Math.min(want, Math.sqrt(2 * dec * 0.8 * Math.max(0, left - 2)) + (left > 4 ? 1.5 : 0));
    if (this.calm) want = Math.min(want, this.lights(dt));
    const free = want;
    this.cap = this.limit();
    this.blocked = this.cap < Math.min(free, 6) && free > 3;
    want = Math.min(want, this.cap);
    this.waited = (this.blocked || this.foeBlock) && Math.abs(sp) < 2 ? this.waited + dt : Math.max(0, this.waited - dt);

    const i0 = L.i(this.ls + 3), fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), align = fx * L.dx[i0] + fz * L.dz[i0];

    const trying = free > 3;
    if ((this.markT += dt) > 1) {
      if (trying && this.ls - this.markS < 1.2) this.stuck += this.markT; else if (this.ls - this.markS > 3) { this.stuck = 0; if (sp > 8) { this.tries = 0; this.flips = 0; } }
      this.markS = this.ls; this.markT = 0;
    }
    if (!trying) this.stuck = 0;
    if (!trying || Math.hypot(v.position.x - this.jamX, v.position.z - this.jamZ) > 8) { this.jam = 0; this.jamX = v.position.x; this.jamZ = v.position.z; } else if (!this.calm) this.jam += dt;
    this.lost = off > 14 ? this.lost + dt : 0;
    const hemmed = this.chased && this.foeBlock && (this.waited > 1 || this.stuck > 1.5);
    if (this.replan <= 0 && !this.walled && (this.lost > 1 || hemmed || (this.stuck > 5 && this.back <= 0 && this.turning <= 0) || this.turning > (this.foeNear(12) ? 3.5 : 6))) {
      this.replan = 4;
      if (hemmed) { if (this.flips < 1 && this.reroute(true)) { this.flips++; return; } }
      else if (this.turning > 3.5) { if (this.way(v.yaw, 3000, true)) return; }
      else if (this.reroute(this.stuck > 5)) return;
    }

    if (free <= 0.5) { this.back = 0; this.out.stop(); this.move(dt, 0, 8); return; }
    if (this.out.on) { if (this.out.tick(v, this.room2, dt)) return; this.fwd = 1; this.still = 0; this.dodgeT = 0; }
    else if (this.chased && !this.calm && !this.walled && free > 3 && this.foeNear(14)) {
      const c = this.chaser(), nose = sp < 3.5 && this.space(1) < 3;
      if (this.out.wants(v, c, this.room2, dt, nose || this.dodgeFree < 3)) {
        const away = yawFromDir(v.position.x - c[0], v.position.z - c[1]);
        if (Math.abs(wrapAngle(this.room2.heading() - away)) > 1.6 && this.space(-1) > 4) {
          const was = this.path, s0 = this.s, left = this.left;
          if (this.way(away, 3000, true) && this.final && this.left > left + 700) { this.take(was, 900, true); this.s = s0; }
        }
        this.back = this.turning = 0; this.out.begin(v, c, this.room2);
        return;
      }
    }
    if (this.manoeuvre(dt, align, free)) return;

    const bend = Math.abs(L.k[L.i(this.ls + 5 + sp * 0.4)]);
    let look = clamp(4.5 + Math.max(0, sp) * 0.6, 5, 24);
    look = clamp(Math.min(look, 0.8 / Math.max(bend, 0.02) + 3.5), 5, 24);
    if (this.lean) look = Math.max(6, look * 0.65);
    this.aim = toward(this.aim, this.want, dt * (this.lean ? 7 : hard ? 3.2 : 1.8));
    const j = L.i(this.ls + look), squeeze = clamp(1 - Math.abs(L.k[j]) * 12, 0.45, 1);
    L.at(this.ls + look, clamp(this.aim, L.wlo[j] - 1, L.whi[j] + 1) * squeeze, A);
    const ex = A.x - v.position.x, ez = A.z - v.position.z, d = Math.max(2, Math.hypot(ex, ez));
    const err = wrapAngle(yawFromDir(ex, ez) - v.yaw);
    let curv = (2 * Math.sin(err)) / d;
    if (Math.abs(err) > 1.3) curv = Math.sign(err) * 0.25;
    if (Math.abs(err) > 0.35) want = Math.min(want, Math.max(5, 16 - Math.abs(err) * 12));
    if (!v.kinematic && sp < 10 && !this.calm && (this.foeBlock || this.stuck > 0 || off > 6 || (this.chased && this.foeNear(14) && sp < 8))) {
      if ((this.dodgeT -= dt) <= 0) { this.dodgeT = 0.15; this.feelArc(curv); }
      curv = this.dodge;
      if (this.dodgeFree < 1) want = 0; else want = Math.min(want, 4 + this.dodgeFree);
    } else this.dodgeT = 0;
    if (this.shaken > 0) want = Math.min(want, 9);

    if (!v.kinematic && (this.feel -= dt) <= 0) {
      this.feel = 0.15;
      this.wall = sp > 1 ? this.ray(1, this.hl + 10) - this.hl : Infinity;
    }
    if (!v.kinematic && this.wall < 3 + sp * 0.5) want = Math.min(want, Math.max(4, this.wall * 1.3));
    const pusher = this.foe;
    if (pusher && !v.kinematic && sp > want + 2 && this.ls - pusher.s > 0 && this.ls - pusher.s < 7 && Math.abs(pusher.o - this.lo) < 1.8) {
      const b = v.body;
      if (b?.isValid() && b.isDynamic()) {
        const w = b.linvel(), k = Math.max(want + 2, sp - 9 * dt) / sp;
        b.setLinvel({ x: w.x * k, y: w.y, z: w.z * k }, true);
      }
    }

    if (this.calm) {
      let sig: 'left' | 'right' | null = null;
      for (const g of L.gates) if (g.turn && g.s > this.ls && g.s - this.ls < 40) { sig = g.turn > 0 ? 'right' : 'left'; break; }
      v.indicator = sig;
    } else v.indicator = this.signal;
    this.move(dt, want, this.slam ? this.brk : this.cap < free ? this.brk * 0.8 : dec * 1.4, curv);
  }

  private mode(dt: number, far: number) {
    const v = this.v;
    if (this.slip > 0) {
      this.slip -= dt;
      if (this.slip <= 0 && (far < 4 || this.things.some((t) => t.kind !== 'parked' && Math.abs(t.s - this.ls) < t.hl + this.hl + 1 && Math.abs(t.o - this.lo) < t.hw + this.hw + 0.3))) this.slip = 0.3;
    }
    const glide = far > (v.kinematic ? 140 : 180) || this.slip > 0 || !this.ctx.physics;
    if (glide && !v.kinematic) { this.kv = v.speed; v.control(0, 0, 0); v.setKinematic(true); }
    else if (!glide && v.kinematic) {
      const sp = Math.max(0, v.speed);
      v.setKinematic(false);
      if (sp > 0.5) v.place(v.position.x, v.position.y + 0.05, v.position.z, v.yaw, sp);
      this.steer = 0; this.rate = 0; this.lastYaw = v.yaw;
    }
  }

  private move(dt: number, want: number, dec: number, curv = 0) {
    const v = this.v, sp = v.speed, acc = (this.calm ? 2.6 : Math.min(7.5, Math.max(this.acc, 5.2) * mix(0.9, 1.1, this.skill))) * this.push;
    if (v.kinematic) { this.roll(dt, want, dec, curv, acc); return; }
    const u = Math.max(0, sp);
    const full = Math.min(0.21, (this.grip * 1.02) / Math.max(1, u * u));
    if (u > 6 && Math.abs(this.asked) > 0.008 && Math.abs(this.steer) < 0.95) {
      const got = this.rate / u;
      if (got * this.asked > 0) this.gain = clamp(this.gain + clamp(1 - got / this.asked, -1, 1) * dt * 0.8, 0.7, 1.6);
    }
    this.asked += (curv - this.asked) * Math.min(1, dt * 6);
    const cmd = clamp(((curv + clamp((curv * u - this.rate) * 0.1, -0.4, 0.4) / Math.max(u, 5)) / full) * this.gain, -1, 1);
    this.steer = toward(this.steer, cmd, dt * (u > 18 ? 4 : 6));
    const dv = want - sp;
    let thr = 0, brk = 0;
    if (want < 0.5) brk = sp > 0.3 || sp < -0.3 ? clamp(dec / this.brk + 0.3, 0.5, 1) : 1;
    else if (sp < -0.5) brk = 1;
    else if (dv > 0) {
      const need = Math.min(acc, dv * 2.5);
      thr = clamp(need / this.acc + 0.12, 0.1, 1);
      if (sp < 2) thr = Math.max(thr, this.calm ? 0.5 : 0.9);
      const extra = need - this.acc;
      const b = v.body;
      if (extra > 0.2 && sp > 1.5 && b?.isValid() && b.isDynamic() && Math.abs(curv) < 0.05) {
        const w = b.linvel(), add = Math.min(extra, 4) * dt;
        b.setLinvel({ x: w.x - Math.sin(v.yaw) * add, y: w.y, z: w.z - Math.cos(v.yaw) * add }, true);
      }
    } else if (dv < -0.7) brk = clamp(Math.min(dec, (-dv - 0.4) * 2.5) / this.brk + 0.05, 0, 1);
    else thr = clamp(0.12 + dv * 0.2, 0, 0.3);
    v.control(thr, Math.abs(sp) < 0.3 && brk ? 0 : this.steer, brk);
  }

  private roll(dt: number, want: number, dec: number, curv: number, acc = 5) {
    const v = this.v;
    this.kv = toward(this.kv, want, (want > this.kv ? acc : dec) * dt);
    const c = clamp(curv, -0.22, 0.22), yaw = v.yaw + c * this.kv * dt, d = this.kv * dt;
    const x = v.position.x - Math.sin(yaw) * d, z = v.position.z - Math.cos(yaw) * d;
    let y = this.ctx.services.world?.groundY(x, z, v.position.y) ?? v.position.y;
    if (!Number.isFinite(y)) y = v.position.y;
    v.place(x, y, z, yaw, this.kv);
  }

  private ray(dir: number, len: number, side = 0) {
    const v = this.v, ph = this.ctx.physics;
    if (!ph) return Infinity;
    const a = v.yaw + side, fx = -Math.sin(a) * dir, fz = -Math.cos(a) * dir;
    const h = ph.raycast({ x: v.position.x, y: v.position.y + 0.8, z: v.position.z }, { x: fx, y: 0, z: fz }, len, SCENERY);
    return h && Math.abs(h.normal.y) < 0.6 ? h.dist : Infinity;
  }

  private space(dir: number) {
    const v = this.v, fx = -Math.sin(v.yaw) * dir, fz = -Math.cos(v.yaw) * dir;
    let free = Math.min(12, this.ray(dir, this.hl + 12) - this.hl);
    for (const o of this.ctx.services.vehicles?.near(v.position.x, v.position.z, 16) ?? []) {
      if (o === v) continue;
      const rx = o.position.x - v.position.x, rz = o.position.z - v.position.z, f = rx * fx + rz * fz;
      if (f <= 0) continue;
      const c = Math.abs(-Math.sin(o.yaw) * fx - Math.cos(o.yaw) * fz), sn = Math.sqrt(Math.max(0, 1 - c * c));
      const el = (o.size.z / 2) * c + (o.size.x / 2) * sn, ew = (o.size.x / 2) * c + (o.size.z / 2) * sn;
      if (Math.abs(rz * fx - rx * fz) < ew + this.hw) free = Math.min(free, f - el - this.hl);
    }
    return free;
  }

  private feelArc(want: number) {
    const v = this.v, x = v.position.x, z = v.position.z, near = (this.ctx.services.vehicles?.near(x, z, 22) ?? []).filter((o) => o !== v);
    let best = -Infinity;
    this.dodge = want; this.dodgeFree = 12;
    for (const k of [want, 0, 0.07, -0.07, 0.14, -0.14, 0.21, -0.21]) {
      const c = clamp(k, -0.21, 0.21);
      let px = x, pz = z, yaw = v.yaw, free = 12;
      for (let d = 1.5; d <= 12; d += 1.5) {
        yaw += c * 1.5; px -= Math.sin(yaw) * 1.5; pz -= Math.cos(yaw) * 1.5;
        const nx = px - Math.sin(yaw) * this.hl * 0.6, nz = pz - Math.cos(yaw) * this.hl * 0.6;
        let hit = false;
        for (const o of near) {
          const rx = nx - o.position.x, rz = nz - o.position.z, fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw);
          const a = Math.max(0, Math.abs(rx * fx + rz * fz) - o.size.z / 2), b = Math.max(0, Math.abs(rz * fx - rx * fz) - o.size.x / 2);
          if (a * a + b * b < this.hw * this.hw * 0.8) { hit = true; break; }
        }
        if (hit) { free = d - 1.5; break; }
      }
      const wall = this.ray(1, this.hl + 8, c * 5) - this.hl;
      free = Math.min(free, Math.max(0, wall));
      const L = this.line!;
      L.project(px, pz, this.ls - 5, this.ls + 20, Q);
      const i = L.i(Q.s), out = Math.max(0, L.wlo[i] - Q.o, Q.o - L.whi[i]);
      const score = free - Math.abs(c - clamp(want, -0.21, 0.21)) * 12 - Math.min(6, out * 1.5);
      if (score > best) { best = score; this.dodge = c; this.dodgeFree = free; }
    }
  }

  private pivot(dir: number, dt: number) {
    const b = this.v.body;
    if (!b?.isValid() || !b.isDynamic() || Math.abs(this.v.speed) < 0.8) return;
    const w = b.angvel(), want = dir * 1.5;
    if (w.y * dir < 1.5) b.setAngvel({ x: w.x, y: toward(w.y, want, 4 * dt), z: w.z }, true);
  }

  private manoeuvre(dt: number, align: number, free: number): boolean {
    const v = this.v, L = this.line!, sp = v.speed;
    if (v.kinematic) return false;
    const i = L.i(this.ls + 8), err = wrapAngle(yawFromDir(L.dx[i], L.dz[i]) - v.yaw);
    if (this.back > 0) {
      this.back -= dt;
      let stop = this.back <= 0 || (this.turning > 0 && Math.abs(err) < 0.6);
      if (!stop && (this.feel -= dt) <= 0) {
        this.feel = 0.1;
        stop = this.space(-1) < 0.8;
        if (!stop && this.turning > 0 && this.back < 1.1) {
          const k = L.i(this.ls), across = -Math.cos(v.yaw) * L.dx[k] + Math.sin(v.yaw) * L.dz[k], tail = this.lo - across * (this.hl + 0.5);
          stop = Math.abs(across) > 0.5 && (tail < L.wlo[k] - this.hw - 0.5 || tail > L.whi[k] + this.hw + 0.5);
        }
      }
      if (stop) { this.back = 0; this.fwd = 1.4; this.still = 0; }
      else { v.control(sp > -4 ? -1 : 0, this.backSteer, 0); if (this.turning > 0) this.pivot(-this.backSteer, dt); this.turning += this.turning > 0 ? dt : 0; return true; }
    }
    if (this.turning <= 0 && align < -0.35 && sp < 7) {
      this.turning = 0.01;
      this.turnDir = Math.abs(err) < 2.6 ? Math.sign(err) : this.lo > 0 ? 1 : -1;
    }
    if (this.turning > 0) {
      this.turning += dt;
      if (Math.abs(err) < 0.7 || this.turning > 12) { this.turning = 0; this.fwd = 0; return false; }
      const dir = Math.abs(err) < 2.4 ? Math.sign(err) : this.turnDir;
      this.still = Math.abs(sp) < 0.6 ? this.still + dt : 0;
      if ((this.feel -= dt) <= 0) {
        this.feel = 0.1;
        const k = L.i(this.ls), fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), across = fz * L.dx[k] - fx * L.dz[k];
        const nose = this.lo + across * (this.hl + 1.5), tail = this.lo - across * (this.hl + 1);
        const edge = (o: number) => o < L.wlo[k] - this.hw - 0.5 || o > L.whi[k] + this.hw + 0.5;
        const leaving = edge(nose) && Math.abs(across) > 0.5 && Math.abs(err) > 1.1 && (!edge(tail) || Math.abs(nose) > Math.abs(tail));
        if ((leaving || this.space(1) < 1.3 || this.still > 0.8) && this.space(-1) > 1.5) { this.back = 1.6; this.backSteer = -dir; this.still = 0; return true; }
      }
      v.control(sp < 4 ? 0.9 : 0.1, dir, 0);
      this.pivot(dir, dt);
      return true;
    }
    this.fwd -= dt;
    this.still = free > 3 && (this.cap > 2.5 || this.foeBlock) && Math.abs(sp) < 0.8 ? this.still + dt : 0;
    if (this.jam > 6 && (this.still > 1 || this.waited > 3) && !this.walled && (this.clearOfFoes(3.5) || (this.waited > 3 && this.space(-1) <= 2 && this.pushedFromBehind()))) { this.slip = 2.5; this.jam = this.stuck = this.tries = 0; return false; }
    if (this.still > 1.2 || (this.waited > (this.calm ? 12 : 2.2) && !this.walled && this.fwd < -1)) {
      this.still = 0; this.tries++;
      if (this.tries > 3 && this.clearOfFoes()) { this.tries = 0; this.slip = 2.5; this.stuck = 0; return false; }
      if (this.space(-1) > 2) { this.back = 1.5; this.backSteer = this.foeBlock && this.foe ? (this.foe.o > this.lo ? -1 : 1) : Math.abs(err) > 0.2 ? -Math.sign(err) : this.lo > this.want ? 1 : -1; this.waited = Math.min(this.waited, 2); return true; }
      if (this.space(1) > 3) { this.fwd = 1.2; }
      else if (this.clearOfFoes()) { this.slip = 2.5; this.stuck = 0; }
    }
    return false;
  }
  private out = new Breakout();
  private room2 = { space: (dir: number) => this.space(dir), heading: () => { const L = this.line!, i = L.i(this.ls + 8); return yawFromDir(L.dx[i], L.dz[i]); } };
  private jam = 0; private jamX = 0; private jamZ = 0;
  private still = 0; private walled = false; private foeBlock = false; private flips = 0; private dodge = 0; private dodgeT = 0; private dodgeFree = 99;
  private clearOfFoes(r = 7) { return !this.foeNear(r) && !this.things.some((t) => t.kind === 'foe' && t.s > this.ls - 3 && t.s - this.ls < 14); }
  private pushedFromBehind() { const c = this.chaser(), v = this.v; return -(c[0] - v.position.x) * Math.sin(v.yaw) - (c[1] - v.position.z) * Math.cos(v.yaw) < -2; }
  private foeNear(r: number) { const c = this.chaser(); return Math.hypot(c[0] - this.v.position.x, c[1] - this.v.position.z) < r; }

  private way(yaw: number, uturn: number, strict: boolean) {
    const C = this.chart, p = this.at;
    if (!C) { this.take(this.path); return false; }
    let next: Path | null;
    if (this.final && this.goal) next = C.onward(p, yaw, this.goal, this.style, { uturn, avoid: this.blocks, wrong: true }) ?? C.onward(p, yaw, this.goal, this.style, { uturn, wrong: true });
    else next = C.flee(p, yaw, this.chaser(), this.style, 700, this.rng, this.blocks);
    if (next && strict) { const q = next.sample(10); if (-q.dx * Math.sin(yaw) - q.dz * Math.cos(yaw) < 0.3) next = null; }
    if (!next && strict) return false;
    this.stuck = 0; this.turning = 0; this.waited = 0; this.back = 0;
    this.take(next ?? this.path, uturn, !!next);
    return true;
  }

  private reroute(jam: boolean) {
    const v = this.v;
    if (!jam) return this.way(v.yaw, 600, false);
    const L = this.line!, i = L.i(this.ls);
    return this.way(yawFromDir(-L.dx[i], -L.dz[i]), 3000, true);
  }

  private lights(dt: number) {
    const L = this.line!, W = this.ctx.services.world, sp = Math.max(0, this.v.speed);
    if (!W) return Infinity;
    for (let g = 0; g < L.gates.length; g++) {
      const G = L.gates[g], d = G.s - this.ls;
      if (d < 4 || g <= this.gate) continue;
      if (d > 60) break;
      if (!G.node) continue;
      const ctl = W.control?.(G.node, G.road), kind = ctl?.kind ?? 'signal';
      if (kind === 'none') { this.gate = g; continue; }
      const stop = d - (ctl?.stopDistance || 10) - this.hl;
      let hold = false;
      if (kind === 'stop') {
        hold = true;
        if (stop < 3 && sp < 1 && (this.gateT += dt) > 0.8) { hold = false; }
      } else {
        const sig = W.signal(G.node, G.road);
        hold = (sig === 'red' || (sig === 'yellow' && stop > 12)) && stop > -2;
        if (hold && sp < 1 && (this.gateT += dt) > 14) hold = false;
      }
      if (!hold) { if (stop < 4) { this.gate = g; this.gateT = 0; } return Infinity; }
      return stop < 1 ? 0 : Math.max(1.5, Math.sqrt(6 * stop));
    }
    return Infinity;
  }

  private look() {
    const L = this.line!, v = this.v, S = this.ctx.services, x = v.position.x, z = v.position.z;
    const out = this.things; out.length = 0; this.foe = null;
    const c = this.chaser(), view = S.pursuit?.view;
    const add = (px: number, pz: number, vx: number, vz: number, fx: number, fz: number, hw: number, hl: number, kind: Thing['kind'], ref: unknown) => {
      L.project(px, pz, this.ls - 30, this.ls + 120, Q);
      const i = L.i(Q.s), dx = L.dx[i], dz = L.dz[i];
      const reachX = 4 + Math.min(kind === 'person' ? 4 : 25, Math.abs(vz * dx - vx * dz) * 2);
      if (Q.o < L.wlo[i] - reachX || Q.o > L.whi[i] + reachX || Q.d > Math.abs(Q.o) + 3) return null;
      const cs = Math.abs(fx * dx + fz * dz), sn = Math.sqrt(Math.max(0, 1 - cs * cs));
      const t: Thing = { s: Q.s, o: Q.o, v: vx * dx + vz * dz, vo: vz * dx - vx * dz, hw: hw * cs + hl * sn, hl: hl * cs + hw * sn, kind, ref };
      out.push(t);
      return t;
    };
    for (const o of S.vehicles?.near(x, z, 115) ?? []) {
      if (o === v || Math.abs(o.position.y - v.position.y) > 3) continue;
      const fx = -Math.sin(o.yaw), fz = -Math.cos(o.yaw), moving = Math.abs(o.speed) > 1;
      let kind: Thing['kind'] = moving || (o.driver !== 'none' && o.owner !== 'activities') ? 'car' : 'parked';
      if (o.driver === 'player' || Math.abs(o.position.x - c[0]) + Math.abs(o.position.z - c[1]) < 1) kind = 'foe';
      else if (o.kind === 'police' && o.owner === 'activities') {
        kind = 'foe';
        if (!moving && view) for (const m of view.marks) if (m.kind === 'roadblock' && Math.hypot(m.at[0] - o.position.x, m.at[1] - o.position.z) < 15) { kind = 'wall'; break; }
      }
      const t = add(o.position.x, o.position.z, fx * o.speed, fz * o.speed, fx, fz, o.size.x / 2, o.size.z / 2, kind, o);
      if (t && o.driver === 'player') this.foe = t;
    }
    const P = S.player;
    if (P && !P.vehicle && Math.abs(P.position.x - x) < 60 && Math.abs(P.position.z - z) < 60) add(P.position.x, P.position.z, P.velocity?.x ?? 0, P.velocity?.z ?? 0, 0, 1, 0.5, 0.5, 'person', P);
    if (S.pedestrians?.count) {
      L.at(this.ls + 20, 0, A);
      for (const q of S.pedestrians.near(A.x, A.z, 26)) {
        if (q.state === 'sit' || Math.abs(q.position.y - v.position.y) > 3) continue;
        add(q.position.x, q.position.z, q.velocity?.x ?? 0, q.velocity?.z ?? 0, 0, 1, 0.5, 0.5, 'person', q);
      }
    }
  }

  private room(o: number, reach: number) {
    let free = reach;
    const sp = Math.max(this.v.speed, 6);
    for (const t of this.things) {
      let ds = t.s - this.ls;
      if (ds <= 0 || t.kind === 'wall') continue;
      if (t.v < -2) ds = Math.max(1, (ds * sp) / (sp - t.v));
      if (ds > reach + 10) continue;
      if (t.kind === 'foe' && t.v > 6 && this.chased) continue;
      if (Math.abs(t.vo) > 3) continue;
      const tau = Math.min(1, ds / sp), w = t.hw + this.hw + (t.kind === 'person' ? 1 : 0.5);
      const o1 = t.o + t.vo * tau;
      if (o < Math.min(t.o, o1) - w || o > Math.max(t.o, o1) + w) continue;
      const slower = Math.max(this.speed, sp) - t.v;
      if (slower < 2 && ds > 12) continue;
      const cost = ds - t.hl - this.hl + (t.v > 0 ? t.v * 1.2 : 0) - (t.v < -2 ? 15 : 0);
      if (cost < free) free = Math.max(0, cost);
    }
    return free;
  }

  private choose() {
    const L = this.line!, sp = Math.max(0, this.v.speed), reach = 25 + sp * 2.2;
    let lo = -Infinity, hi = Infinity, wlo = -Infinity, whi = Infinity;
    for (let d = 0; d <= 8 + sp * 0.7; d += 4) { const i = L.i(this.ls + d); lo = Math.max(lo, L.lo[i]); hi = Math.min(hi, L.hi[i]); wlo = Math.max(wlo, L.wlo[i]); whi = Math.min(whi, L.whi[i]); }
    const i0 = L.i(this.ls + 8);
    if (lo > hi) { lo = L.lo[i0]; hi = L.hi[i0]; }
    if (wlo > whi) { wlo = L.wlo[i0]; whi = L.whi[i0]; }
    wlo = Math.min(wlo, lo); whi = Math.max(whi, hi);
    let pref = L.home[i0];
    if (this.calm) { if (this.waited < 5) { lo = Math.min(hi, Math.max(lo, Math.min(0.5, pref) - 0.3)); wlo = lo; whi = hi; } }
    else {
      const extra = this.waited > 1.5 && !this.foeBlock ? 1.2 : 0;
      wlo -= extra; whi += extra;
      if (!extra && L.clearAhead(this.ls, 60) < 20 + sp * 1.5) { wlo = Math.min(lo, Math.max(wlo, lo - 1)); whi = Math.max(hi, Math.min(whi, hi + 1)); }
    }
    const f = this.foe;
    if (this.chased && f && f.s < this.ls + 2 && this.ls - f.s < 30 && whi - wlo > 2.4) {
      if (!this.side || this.ls - f.s > 26) this.side = this.lo - wlo >= whi - this.lo ? -1 : 1;
      if (Math.abs(f.o - this.lo) > 1.2 && this.ls - f.s < 16) this.side = Math.sign(f.o - this.lo);
      const gapW = 2 * this.hw + 0.8;
      if (this.side < 0) { pref = Math.max(pref, wlo + gapW); hi = Math.max(hi, Math.min(whi, pref)); }
      else { pref = Math.min(pref, whi - gapW); lo = Math.min(lo, Math.max(wlo, pref)); }
    } else if (!f) this.side = 0;
    if (this.lean) { lo = wlo; hi = whi; }
    pref = clamp(pref + this.lean, lo, hi);
    let a = -Infinity, b = Infinity;
    for (const t of this.things) {
      if (t.kind === 'wall') continue;
      const ds = t.s - this.ls, len = t.hl + this.hl, closing = Math.max(0, t.v - sp);
      if (ds > len + 0.5 || ds < -(len + 1 + (t.kind === 'foe' ? Math.min(14, 3 + closing * 1.5) : Math.min(8, closing)))) continue;
      const w = t.hw + this.hw + 0.4;
      if (Math.abs(t.o - this.lo) < w * 0.8 && Math.abs(ds) > len * 0.8) continue;
      if (t.o < this.lo) a = Math.max(a, Math.min(this.lo, t.o + w)); else b = Math.min(b, Math.max(this.lo, t.o - w));
    }
    const cur = clamp(this.want, wlo, whi);
    this.keep -= 0.12;
    let best = cur;
    if (this.lean || this.keep <= 0 || this.room(cur, reach) < reach * 0.6) {
      let top = -Infinity;
      const n = Math.max(1, Math.ceil((whi - wlo) / 0.6));
      for (let c = -2; c <= n; c++) {
        const o = c === -2 ? pref : c === -1 ? cur : wlo + ((whi - wlo) * c) / n;
        if ((o < a && o < this.lo) || (o > b && o > this.lo)) continue;
        const out = Math.max(0, lo - o, o - hi);
        const q = this.room(o, reach) - Math.abs(o - cur) * 1.5 - Math.abs(o - pref) * (this.lean ? 4 : 1.2) - (out > 0 ? 4 + out * 3 : 0);
        if (q > top) { top = q; best = o; }
      }
      if (Math.abs(best - this.want) > 0.6) this.keep = 0.8;
    }
    this.want = a > b ? this.lo : clamp(best, a, b);
  }

  private limit() {
    let cap = Infinity;
    const sp = Math.max(0, this.v.speed), b = this.calm ? 4 : 6;
    this.walled = false; this.foeBlock = false;
    for (const t of this.things) {
      const ds = t.s - this.ls;
      if (ds <= 0 || (this.slip > 0 && t.kind === 'parked')) continue;
      const len = t.hl + this.hl, w = t.hw + this.hw + (t.kind === 'person' ? 0.6 : t.kind === 'parked' ? 0.05 : 0.25);
      if (t.kind === 'wall') {
        const c = Math.sqrt(2 * 7 * Math.max(0, ds - len - 3));
        if (c < cap) { cap = c; this.walled = true; }
        continue;
      }
      const tau = Math.min(2, ds / Math.max(sp, 5));
      const mine = this.lo + (this.want - this.lo) * clamp((ds - len) / (6 + sp * 0.5));
      const o0 = t.o + t.vo * Math.max(0, tau - 0.5), o1 = t.o + t.vo * (tau + 0.4);
      const cross = Math.abs(t.vo) > (t.kind === 'person' ? 0.8 : 2);
      if (t.kind === 'person' && !cross && Math.abs(t.o - mine) > w) continue;
      const inside = cross ? mine > Math.min(o0, o1) - w && mine < Math.max(o0, o1) + w || (Math.abs(t.o - mine) < w && tau < 0.8)
        : (Math.abs(t.o + t.vo * Math.min(tau, 0.8) - mine) < w) || (Math.abs(t.o - this.lo) < (t.kind === 'parked' ? w - 0.45 : w - 0.2) && ds - len < (t.kind === 'parked' ? 2 : 3 + sp * 0.4));
      if (inside && t.kind === 'parked' && Math.abs(t.o - this.want) > w + 0.3 && Math.abs(t.o - this.lo) > w - 0.6) { cap = Math.min(cap, 6); continue; }
      if (!inside) continue;
      if (this.waited > 2.5 && !this.calm && t.kind !== 'person' && Math.abs(t.o - this.lo) > w * 0.75) continue;
      if (t.kind === 'foe' && this.chased) {
        if (t.v > 5) { if (ds - len < 6 && t.v < sp - 4) cap = Math.min(cap, Math.max(t.v, 8)); continue; }
        if (ds - len < 8) this.foeBlock = true;
        cap = Math.min(cap, ds - len < 10 ? 7 : Math.max(7, Math.sqrt(2 * b * Math.max(0, ds - len))));
        continue;
      }
      const lead = Math.max(0, t.v), gap = ds - len - (this.calm ? 3 : 2.5) + Math.min(0, t.v) * 1.2;
      let c = gap < 0 ? Math.max(0, lead + gap) : Math.sqrt(lead * lead + 2 * b * gap);
      if (ds < len && Math.abs(t.o - this.lo) > w * 0.8) c = Math.max(c, lead, 3);
      if (c < cap) cap = c;
    }
    return cap;
  }

}

export const driverFor = (ctx: Ctx, v: Vehicle, chaser: () => XZ): Driver => new Wheel(ctx, v, chaser);
export const wheelOf = (d: Driver) => (d instanceof Wheel ? d : null);
