import { Quaternion, Vector3 } from 'three';
import { roofDrag } from '../ngarage/roofdrag.ts';
import { GROUP, type Physics } from '../../../core/physics.ts';
import type { Chassis, Controls } from '../chassis.ts';
import { Relief } from '../bugwalk/relief.ts';
import { Rocker } from '../drive3c/rock.ts';
import { Motor } from '../ninput/motor.ts';
import { Arc, blow } from '../nroad/air.ts';
import { About } from '../ncarin2/about.ts';
import { Haul } from '../nchase/haul.ts';
import { Offroad } from '../nroad/offroad.ts';
import { Traction } from '../ntraffic2/traction.ts';
import { footing } from '../handling/steering.ts';
import { Keys } from '../ntraffic2/keys.ts';
import { backingLock } from '../nheavy/backing.ts';
import { Burnout } from '../nheavy/burnout.ts';
import { Feather } from '../nheavy/feather.ts';
import { easedDrag } from '../drive-speed/eased.ts';
import { dragUnderBrake } from '../nheavy/slow.ts';
import { Trim } from '../nheavy/trim.ts';
import { Balance, characterOf, coastScrub, driveLeft, gasScrub, looseness } from './balance.ts';
import { RangedSlide } from '../bugwalk/range.ts';
import { cruiseShare, partDrag, partDrive, stickHelp } from './pad.ts';
import { WetRoad } from '../ntraffic2/wet.ts';
import { Ride } from './ride.ts';
import { PullAway } from '../drive-speed/pullaway.ts';
import { approach, briskGrip, clamp, cornerGrip, driveTune, ease, follow, keyCurve, maxTurn, mix, ramp, slideDepth, stickCurve, stickToward, torque, triggerCurve, wrap, type DriveTune } from './tune.ts';

interface Mult { accel?: number; grip?: number; brake?: number; top?: number }
interface Extras { fit?: Mult | null; tuning?: Mult | null; wear?: { power: number; grip: number; pull: number }; tank?: { level: number; draw(want: boolean, dt: number, earned?: number): boolean } | null; loose?: number }

const DOWN = { x: 0, y: -1, z: 0 };
const q = new Quaternion(), pos = new Vector3(), fwd = new Vector3(), up = new Vector3(), right = new Vector3(), vel = new Vector3(), w = new Vector3();
const aim = new Vector3(), err = new Vector3(), tilt = new Vector3();
const turn = (v: Vector3, a: number) => { const c = Math.cos(a), s = Math.sin(a), x = v.x; v.x = x * c + v.z * s; v.z = v.z * c - x * s; };
const yawOf = (x: number, z: number) => Math.atan2(-x, -z);

export class Driver {
  t: DriveTune;
  readonly slide = new RangedSlide();
  readonly ride: Ride;
  readonly offroad: Offroad;
  private readonly rocker: Rocker;
  readonly motor: Motor;
  active = false;
  private c: Chassis;
  private readonly about = new About();
  private p: Physics;

  private input = 0;
  private readonly keys = new Keys();
  private readonly crawl = new PullAway();
  private rate = 0;
  private readonly turnIn = { x: 0, v: 0 };
  private afterSlide = 0;
  private pose = 0;
  private readonly balance = new Balance();
  readonly wet = (this.balance.wet = new WetRoad());
  private commit = 0;
  readonly haul = new Haul();
  private pressed = 0; private bite = 0;
  private swing = 0; private side = 0;
  private readonly feather = new Feather();
  readonly burnout = new Burnout();
  gearless = false;
  private readonly relief = new Relief();
  private swept = 0; private dwell = 0;
  private pedal = 0;
  private reverseHold = 0;
  readonly traction = new Traction();
  private onGas = false;
  readonly trim = new Trim();
  private sinceCrash = 9;
  private age = 0;
  private air = 0;
  private sinceLand = 9;
  private lastYaw = 0;
  private blocked = 0;
  private armed = false; private trimPitch = 0; private trimBank = 0; private look = 0; private height = 0; private carried = 0;
  private floor = new Vector3(0, 1, 0);
  private readonly arc: Arc;

  constructor(p: Physics, c: Chassis) { this.p = p; this.c = c; this.t = driveTune(c.spec); this.ride = new Ride(p, c.spec); this.offroad = new Offroad(c.spec); this.arc = new Arc(p); this.rocker = new Rocker(p, c.spec); this.motor = new Motor(c.spec, c.tune); }

  reset() {
    this.input = this.rate = this.pose = this.commit = this.swept = this.dwell = this.pedal = this.reverseHold = this.age = this.air = this.blocked = this.carried = 0;
    this.turnIn.x = this.turnIn.v = this.afterSlide = this.pressed = this.bite = this.swing = this.side = 0; this.feather.reset(); this.balance.reset(); this.burnout.reset(); if (this.c.state.burnout) this.c.state.burnout = 0;
    this.sinceCrash = this.sinceLand = 9; this.onGas = false; this.lastYaw = 0;
    this.slide.reset(); this.ride.reset(); this.offroad.reset(); this.rocker.reset(); this.trim.reset();
  }

  crashed() { this.sinceCrash = 0; this.slide.reset(); this.pose = 0; this.commit = 0; this.balance.reset(); }

  step(dt: number, k: Controls, surface: number, health: number) {
    const c = this.c, b = c.body, s = c.spec, u = c.tune, H = c.state, R = this.ride, T = c.touch!, D = this.slide;
    const t = u === this.t.base ? this.t : (this.t = { ...driveTune(s), base: u, drift: this.t.bendy ? 0 : slideDepth(u), sustain: u.thrust > 0 });
    const X = c as unknown as Extras, M = X.fit ?? null, U = X.tuning ?? c.upgrades, W = X.wear;
    if (X.loose) X.loose = Math.max(0, X.loose - dt);
    this.sinceCrash += dt; this.age += dt; this.sinceLand += dt;
    surface = this.trim.damp.grip(surface); this.trim.kit.read(U); D.reach = this.trim.kit.slide;
    if (b.isSleeping()) {
      if (!k.throttle && !k.steer && !(this.burnout.gas > 0.5 && this.burnout.brake > 0.4)) {
        if (X.tank) { X.tank.draw(false, dt); H.boosting = false; (H as { boost?: number }).boost = X.tank.level; }
        c.speed = c.slip = c.strain = c.launch = c.load = 0; c.preVel.set(0, 0, 0); c.braking = k.brake > 0.05; c.steer = this.crawl.asleep(dt); this.input = 0; return;
      }
      b.wakeUp();
    }
    pos.copy(b.translation()); q.copy(b.rotation());
    fwd.set(0, 0, -1).applyQuaternion(q); up.set(0, 1, 0).applyQuaternion(q); right.set(1, 0, 0).applyQuaternion(q);
    vel.copy(b.linvel()); w.copy(b.angvel());
    const fl = Math.hypot(fwd.x, fwd.z) || 1, fx = fwd.x / fl, fz = fwd.z / fl, head = yawOf(fx, fz);
    let hs = Math.hypot(vel.x, vel.z);
    const v = (c.speed = vel.x * fx + vel.z * fz), sp = Math.abs(v), yawRate = w.y;

    const robbed = this.active ? Math.abs(this.lastYaw - yawRate) : 0;
    this.blocked = robbed > 0.4 ? 0.15 : Math.max(0, this.blocked - dt);

    const upright = up.y > 0.6;
    const was = R.n;
    const rocking = !c.dead && !c.water && this.sinceCrash > 0.5 && this.rocker.step(dt, k.steer, pos, fwd, up, vel, w);
    if (upright && !this.rocker.rolling) R.probe(dt, pos, q, up, fwd, right, vel, was ? 0.15 : 0);
    else R.n = 0;
    let n = R.n;
    if (n && was && this.sinceLand > 0.3 && vel.y - R.climb > 3.2 && R.gap > 0.12) n = R.n = 0;
    const H0 = this.air;
    H.sinceLanding += dt;
    if (n && H0 > 0.2) {
      H.landing = blow(vel, R.under); H.sinceLanding = 0; c.landed = H0; this.sinceLand = 0;
      if (H0 > 0.25 && vel.y < -1.5) c.knock(-vel.y / 13, 0, 0);
      R.flight.land(H0, vel, fwd, right, this.sinceCrash > 1 ? R.under : null);
      if (H0 > 0.5) this.sinceCrash = Math.max(this.sinceCrash, 1);
    } else if (R.knock && this.age > 0.4) c.knock(R.knock * 0.8, R.knockFront * 0.1, R.knockSide * 0.1);
    c.grounded = n;
    const tookOff = !n && this.air === 0;
    this.air = n ? 0 : this.air + dt;

    let drive = 0, brake = clamp(k.brake, 0, 1);
    const thr = k.analog ? triggerCurve(clamp(k.throttle, -1, 1)) : clamp(k.throttle, -1, 1);
    if (thr > 0.01) { if (v < -1) brake = Math.max(brake, thr); else drive = thr; this.reverseHold = 0; }
    else if (thr < -0.01) {
      if (v > 0.8) { brake = Math.max(brake, -thr); this.reverseHold = 0.15; }
      else if (this.reverseHold > 0) { this.reverseHold -= dt; brake = 1; }
      else drive = thr;
    } else this.reverseHold = 0;
    const O = this.burnout, burning = O.step(dt, v, n >= 3 && !c.water && !c.dead && !k.handbrake && u.thrust > 0 && u.angle > 0 && !t.bendy && this.sinceCrash > 0.5, k.steer);
    if (burning) { drive = O.gas; brake = 0; this.reverseHold = 0; }
    if (c.dead) { drive = 0; brake = Math.max(brake, Math.abs(thr)); }
    c.reversing = drive < 0 || (v < -0.8 && thr <= 0);

    const boost = X.tank && !c.dead ? X.tank.draw(k.boost && drive > 0 && !k.handbrake && !burning, dt, D.amount > 0.5 ? 0.1 : 0) : k.boost;
    const top = s.top * (M?.top ?? 1) * (boost ? 1.25 : 1) * (0.6 + 0.4 * health);
    const accel = s.accel * t.accel * (M?.accel ?? 1) * (U?.accel ?? 1) * (W?.power ?? 1) * (0.5 + 0.5 * health) * (boost ? 1.55 : 1) * (0.75 + 0.25 * surface);
    const engine = accel * torque(Math.max(v, 0) / top, u.torque);
    this.offroad.step(dt, hs, accel, top, u.torque, n >= 2);
    let a = 0;
    const shaped = this.motor.step(dt, v, n >= 2 && !D.dir && !k.handbrake ? Math.max(0, drive) : 0, drive * engine, this.gearless, !!boost, this.age, Math.abs(this.rate) * hs);
    const settle = k.analog && drive > 0 && !boost ? cruiseShare(k.throttle) * top : Infinity;
    if (drive > 0) a = drive * engine * partDrive(v, settle) * shaped;
    else if (drive < 0) { const f = clamp(-v / t.reverse, 0, 1); a = drive * t.reversePull * (0.6 + 0.4 * health) * (1 - f ** 3); }
    c.power = approach(c.power, drive, dt * (drive === 0 ? 8 : 6 * u.response));
    if (drive > 0 || this.trim.surge.busy) a = this.trim.surge.step(dt, a, boost, Math.max(0, drive), v, accel, top, u.torque);
    if (drive !== 0) a *= 0.6 + 0.4 * Math.min(1, Math.abs(c.power));
    a = this.crawl.pull(dt, this.age, t, a, drive, k.throttle, v, accel, !!k.analog, !boost && !k.handbrake && !c.water && !c.dead && n >= 2);

    const gas = drive > 0.8;
    if (gas && !this.onGas && !c.water && sp < 3 && u.thrust > 0 && (u.burnout || boost || surface < 0.85)) c.launch = 1;
    this.onGas = gas;
    c.launch = Math.max(O.spin, gas && v < 9 && !c.water ? Math.max(0, c.launch - dt * 1.6) : 0);
    if (burning) a = O.creep(v, dt);

    a = this.traction.step(dt, u, a, accel, drive, v, top, k.steer, surface, n >= 2 && !c.water && !boost && !k.handbrake && !D.dir && !t.bendy, this); c.launch = this.traction.shown(c.launch, v);
    const ford = Math.min(s.top, 7) * (1 - 0.75 * c.water * c.water);
    if (c.water > 0) a *= clamp(1.5 - sp / ford, 0, 1);

    this.offroad.lean(dt, R.under, hs > 1 ? vel.x / hs : fx, hs > 1 ? vel.z / hs : fz, hs, top, this.rate, Math.max(0, a * (v < -0.3 ? -1 : 1)), this.pedal * s.brake + (drive === 0 && brake === 0 ? 1 + sp * 0.022 : 0), n >= 3);
    const road = footing(u, surface), felt = this.trim.damp.feel(u, road);
    const grip = cornerGrip(t, s.grip * (0.35 + 0.65 * road) * (M?.grip ?? 1) * (U?.grip ?? 1) * (W?.grip ?? 1) * this.offroad.grip, hs);
    const steerIn = clamp(k.steer, -1, 1);
    const slipNow = hs > 0.5 ? wrap(head - yawOf(vel.x, vel.z)) : 0;
    D.update(dt, t, steerIn, drive, k.handbrake, v, !c.water && v > 0 && (n >= 2 || D.dir !== 0), !!k.analog);
    if (k.handbrake) { if (!(D.dir && D.kicking)) { brake = Math.max(brake, 0.85); a = 0; drive = Math.min(drive, 0); } }
    c.braking = brake > 0.05 || burning || (k.handbrake && D.kicking);
    this.pedal = approach(this.pedal, brake, dt * (brake > this.pedal ? 10 : 14));
    this.pedal = this.crawl.pedal(this.pedal, drive, brake, v);

    if (Math.abs(steerIn) > 0.3) { if (steerIn * this.side < 0) this.swing = 1; this.side = Math.sign(steerIn); } else this.side = approach(this.side, 0, dt * 5);
    this.swing = Math.max(0, this.swing - dt * 2.5);
    this.input = k.analog ? stickToward(this.input, stickCurve(steerIn, hs), dt, hs, t.sharp, Math.min(1, this.swing * 2)) : this.keys.wind(this.input, steerIn, dt, hs, t.sharp, 1 + 0.5 * this.feather.step(dt, steerIn) * ramp(hs, 18, 30), v > 0 && !D.dir && !k.handbrake);
    const settled = ramp(this.sinceCrash, 0.08, 0.5);

    const help = k.analog ? stickHelp(steerIn) : Math.abs(steerIn) > 0.7 ? 1 : 0;
    this.wet.step(dt, u, surface, v, drive, this.pedal);
    const heldIn = help > 0 && v > 6 && (n >= 2 || this.air < 0.15) && !D.dir && !c.water;
    if (steerIn * this.rate < 0) { this.swept = 0; this.commit = 0; this.dwell = 0; this.balance.reverse(); }
    this.dwell = heldIn ? this.dwell + dt : 0;
    this.commit = approach(this.commit, this.dwell > 0.1 ? help : 0, dt * 4);
    const dig = this.haul.dig(dt, s, t, this.age, this.commit, this.dwell, this.swept, v);
    this.swept = this.commit > 0 ? this.swept + Math.abs(this.rate) * dt : Math.max(0, this.swept - dt * 6);

    const lock = k.analog ? this.input : keyCurve(this.input, hs) * this.keys.even(this.bite * ramp(hs, 8, 13), t.sharp);
    this.pressed = !k.analog && Math.abs(steerIn) > 0.7 && steerIn * this.input >= 0 ? this.pressed + dt : 0;
    this.bite = approach(this.bite, this.pressed > 0.12 && this.pressed < 0.8 && !D.dir ? 1 : 0, dt * (this.pressed > 0.12 && this.pressed < 0.8 ? 10 : 4));
    const B = this.balance, K = characterOf(u), budget = B.budget(dt, K, v > 0 ? this.pedal : 0, drive, Math.abs(lock), hs, felt, n >= 2 && v > 0 && !t.bendy, engine / Math.max(0.1, accel));
    const most = this.trim.kit.turn(t, hs, U?.grip ?? 1, grip * briskGrip(t, hs) * (1 + 0.025 * dig * ramp(v, 16, 22)) * (1 + 0.065 * this.bite * ramp(v, 8, 13)) * (1 + 0.1 * dig * ramp(v, 7, 11) * (1 - ramp(v, 13, 17)) * (1 - ramp(this.swept, 1.2, 1.8)))) * budget;
    const bias = W?.pull && v > 0 ? W.pull * 0.12 * Math.min(1, v / 12) : 0;
    const dir = this.crawl.way(v, drive);
    const ask = burning ? O.swing : clamp(lock + bias, -1, 1) * most * (dir < 0 ? -backingLock(hs) : 1);

    const glide = n >= 2 ? T.carrying(fwd, vel, ask) : 0;
    if (glide > 0 && D.dir) D.reset();
    const about = this.about.step(dt, this.age, t, help, steerIn, v, this.rate, grip, (n >= 2 || this.air < 0.15) && !D.dir && !k.handbrake && !boost && !glide && !c.water && !c.dead && dir > 0 && this.sinceCrash > 0.5);

    const brakes = s.brake * t.brake * (M?.brake ?? 1) * (U?.brake ?? 1) * (0.3 + 0.7 * surface);
    let decel = this.pedal * brakes * mix(0.75, 1, ramp(sp, 0, 5)) * this.wet.brake;
    if (drive === 0 && brake === 0) decel += mix(2.6, 1, ramp(sp, 0.5, 3)) + sp * 0.022;
    else if (settle < Infinity && brake === 0) decel += partDrag(v, settle, 1 + sp * 0.022);
    if (drive === 0 && brake === 0) decel += this.crawl.coast(mix(2.6, 1, ramp(sp, 0.5, 3)) + sp * 0.022, sp);
    if (drive === 0) decel += dragUnderBrake(brake, sp);
    if (v > top) decel += this.trim.surge.over(v, top);
    decel += this.offroad.drag;
    if (about) { a = this.about.pull(a, v); decel += this.about.drag(v); }
    c.load = follow(c.load, clamp(a - this.pedal * brakes * Math.sign(v || 1), -15, 15) * Math.min(1, sp / 4), 7, dt);

    const scrubbing = dig * ramp(v, this.trim.kit.pace(t.cornerPace) - 2, this.trim.kit.pace(t.cornerPace) + 5) * (1 - ramp(v, 26, 42)), entry = scrubbing * (1 - ramp(this.swept, 1.3, 2.2));
    const use = (Math.abs(this.rate) * hs) / Math.max(1, grip);

    let yaw = yawRate, lateral = 0, strain = 0;
    const pivot = s.axles[s.axles.length - 1];
    if (n >= 2 && glide > 0) {
      this.pace(dt, a, decel, fx, fz);
      T.carry(vel, ask, glide, dt);
      yaw = follow(yawRate, T.align(fwd, vel, ask), 14 * glide, dt);
      this.rate = yaw * 0.5; this.pose = 0; B.release(); this.sinceCrash = Math.max(this.sinceCrash, 1);
      c.slip = 0;
    } else if (n >= 2) {
      const sliding = D.dir !== 0 && dir > 0 && hs > 4;
      const releasing = Math.abs(ask) < Math.abs(this.rate) || ask * this.rate < 0;
      const Y = this.turnIn; Y.x = this.rate;
      this.afterSlide = sliding ? 1 : Math.max(0, this.afterSlide - dt * 1.5);
      const calm = releasing ? mix(32, 28, ramp(hs, 10, 35)) : mix(22, 20, ramp(hs, 10, 35));
      const w0 = mix(releasing ? 50 : 45, calm, this.afterSlide) * t.sharp ** 0.8 * this.trim.kit.sharp * (1 - 0.5 * looseness(felt) * ramp(hs, 6, 14));
      this.rate = ease(Y, ask, w0, dt);
      if (!k.analog) this.rate = this.keys.settle(Y, ask, w0, dt, this.afterSlide);
      if (!ask && Math.abs(this.rate) < 0.002) this.rate = Y.v = 0;
      const lead = dir > 0 ? Math.sign(this.rate) * t.lead * ramp(use, 0.3, 0.95) * ramp(hs, 8, 14) : 0;
      this.pose = follow(this.pose, lead * mix(1, 0.5, ramp(hs, 20, 40)), 6, dt);
      if (sliding) this.pose += B.release();
      else if (dir < 0) B.release();
      else B.update(dt, K, this.rate, use, hs, drive, felt, dir > 0 && !t.bendy && settled > 0.9);

      const off = dir > 0 ? wrap(slipNow - this.pose - B.x) : wrap(slipNow - Math.PI);
      const wild = hs > 5 ? ramp(Math.abs(off), 1.0, 1.3) : 0;
      const hold = settled * (1 - wild) * (n === 2 ? 0.8 : 1);

      let bend = this.rate, push = a * dir, drag = decel + (a > 0 || (settle < Infinity && drive > 0) ? gasScrub(scrubbing, entry, v) : 0) + ramp(use, 0.6, 1) * 0.4 * ramp(hs, 8, 12), fix = 0.3;
      bend = this.traction.sway(dt, bend, hs, B.x, !sliding && dir > 0 && settled > 0.9);
      if (dir > 0 && push > 0) push *= driveLeft(scrubbing, entry);
      if (settle < Infinity && drive > 0 && dir > 0 && brake === 0) drag = easedDrag(drag, decel, a, engine, scrubbing, entry, v, settle);
      if (push < 0) { drag -= push; push = 0; }
      if (about) bend *= this.about.more;
      if (a === 0 && dir > 0 && !(settle < Infinity && drive > 0)) drag += brake === 0 ? coastScrub(scrubbing, entry, engine, decel, v) : entry * 2;
      ({ push, drag } = this.relief.apply(dt, scrubbing, entry, v, use, engine, decel, dir < 0 ? -1 : a > 0 || (settle < Infinity && drive > 0) ? 1 : a === 0 && brake === 0 ? 0 : -1, push, drag));
      if (sliding) {
        D.sense(road, s.accel); const o = D.steer(dt, t, hs, grip, ask, engine, drive, k.handbrake, this.rate, this.pose, slipNow);
        bend = this.rate = o.rate; Y.v = 0; this.pose = o.angle;
        fix = D.momentum.finish(o, D, dt, hs, engine, drive, k.handbrake, slipNow, brake);
        push = Math.max(0, o.push); drag = Math.max(0, -o.push) + (brake > 0.05 && !k.handbrake ? decel * 0.6 : 0);
      }
      if (hold > 0.05 && hs > 0.05) {

        const reach = t.bendy ? 0 : pivot * 0.6 * (1 - ramp(hs, 3, 9));
        const goal = this.pose + this.traction.tail - (sliding ? 0 : Math.atan2(bend * reach, Math.max(hs, 2)) * dir);
        const actual = dir > 0 ? slipNow - B.x : wrap(slipNow - Math.PI);
        const trust = ramp(hs, 0.5, 3);
        const miss = wrap(goal - actual);
        const stray = sliding || t.bendy ? 0 : ramp(Math.abs(miss), 0.1, 0.45);
        const lim = mix(1.4, 2.2, stray), close = (sliding ? D.out.close : clamp(miss * mix(9, 8, D.amount), -lim, lim)) * trust;
        const share = t.bendy ? 1 : mix(1, mix(fix, 0.55, stray), ramp(hs, 3, 9));
        drag += stray * 4 * trust;
        let path = bend - close * share, body = bend + close * (1 - share) + B.rate;
        if (sliding) { const cut = D.excess(body); path -= cut; body -= cut; }
        if (this.sinceCrash < 1 && dir < 0 && drive >= 0) drag += 5;
        const next = Math.max(0, hs + (push - drag) * dt);
        vel.x *= next / hs; vel.z *= next / hs; hs = next;
        turn(vel, path * dt * hold);
        if (trust < 1 && hs > 0) {
          const want = head + (dir > 0 ? 0 : Math.PI) - goal + body * dt;
          turn(vel, wrap(want - yawOf(vel.x, vel.z)) * (1 - trust) * hold);
        }
        yaw = mix(follow(yawRate, ask, 4, dt), body, hold);
        lateral = bend * hs * dir;
        strain = hs > 6 ? (Math.abs(bend) * hs) / grip : 0;
      } else if (hold > 0.05) {
        this.pace(dt, a, decel, fx, fz);
        yaw = follow(yawRate, burning ? O.swing : 0, 20, dt);
      } else {
        this.skid(dt, fx, fz, decel, a);
        yaw = follow(clamp(yawRate, -2.5, 2.5), ask, 4, dt);
        this.rate = clamp(yawRate, -most, most); B.release();
      }
      if (this.blocked > 0 && hs < 8) yaw = mix(yaw, yawRate, 0.6);
      const side = -(vel.x * -fz + vel.z * fx);
      c.slip = t.bendy && !sliding ? 0 : Math.abs(side + yaw * pivot) * (sliding ? 1 : ramp(hs, 6, 12));
      if (sliding) c.slip = Math.max(c.slip, 8 * D.amount);
    } else {
      c.slip = 0;
      if (rocking) this.air = 0; else this.fly(dt, k, tookOff, u.air);
    }
    c.drift = D.amount; c.strain = strain;

    hs = Math.hypot(vel.x, vel.z);
    if (c.water > 0 && hs > ford) {
      const d = c.water, f = Math.max(ford, hs - (6 + 6 * d + (hs - ford) * 0.5 + (0.01 + 0.03 * d) * hs * hs) * dt) / hs;
      vel.x *= f; vel.z *= f;
    }

    if (n >= 1) {
      const calm = 0.4 + 0.6 * ramp(this.sinceCrash, 0, 0.6);
      R.settle(dt, vel, w, up, n >= 3 ? 1 : n === 2 ? 0.8 : 0.4, calm, this.sinceLand < 0.5 ? 1 : 0);
      if (n === 1) w.y = follow(w.y, 0, 4, dt);
    }
    if (n >= 2) w.y = yaw;

    const shown = clamp(this.input * Math.min(s.steer, Math.max(0.12, Math.atan((t.wheelbase * most) / Math.max(1, hs)) * 1.6)), -s.steer, s.steer);
    c.steer = this.crawl.wheels(dt, follow(c.steer, D.amount > 0.1 ? clamp(shown * 0.5 - slipNow * 0.9, -s.steer, s.steer) : shown, 14, dt), this.input, s.steer, hs);

    H.airborne = this.air > 0.15; H.airTime = this.air;
    H.drift = D.amount; H.driftAngle = v > 3 ? slipNow : 0; H.driftTime = D.amount > 0.3 ? H.driftTime + dt : 0;
    R.flight.load = lateral; H.accel = c.load; H.lateral = follow(H.lateral, clamp(lateral, -40, 40), 8, dt);
    H.load = strain; H.wheelspin = c.launch;
    if (O.driven) { H.burnout = O.spin; H.driven = O.driven; }
    H.boosting = boost && drive > 0.5 && !burning; H.handbrake = k.handbrake; H.scrape = T.scrape;
    if (X.tank) (H as { boost?: number }).boost = X.tank.level;
    this.lastYaw = w.y; this.active = true;
    b.setLinvel(vel, false); b.setAngvel(w, false);
    c.preVel.copy(vel); T.preSpin.copy(w);
  }

  private pace(dt: number, a: number, decel: number, fx: number, fz: number) {
    const along = vel.x * fx + vel.z * fz;
    let next = along + a * dt;
    next = approach(next, 0, decel * dt);
    vel.x += fx * (next - along); vel.z += fz * (next - along);
  }

  private skid(dt: number, fx: number, fz: number, decel: number, a: number) {
    const along = vel.x * fx + vel.z * fz, sx = vel.x - fx * along, sz = vel.z - fz * along, side = Math.hypot(sx, sz);
    const cut = side > 0 ? Math.max(0, side - 9 * dt) / side : 0;
    const next = approach(along + a * dt, 0, (decel + 1) * dt);
    vel.x = fx * next + sx * cut; vel.z = fz * next + sz * cut;
  }

  private fly(dt: number, k: Controls, tookOff: boolean, authority: number) {
    const fresh = this.sinceCrash > 0.4, hs = Math.hypot(vel.x, vel.z);
    if (tookOff) { this.armed = k.throttle <= 0.1; this.trimPitch = this.trimBank = this.look = 0; this.carried = clamp(this.rate, -1, 1); this.arc.launch(up, fwd); }
    if ((this.look -= dt) <= 0) {
      this.look = 0.1;
      aim.set(pos.x + vel.x * 0.35, pos.y + 1, pos.z + vel.z * 0.35);
      const hit = this.p.raycast(aim, DOWN, 40, GROUP.ground | GROUP.static);
      this.height = hit ? hit.dist - 1 : 40;
      if (hit && hit.normal.y > 0.8) this.floor.set(hit.normal.x, hit.normal.y, hit.normal.z); else this.floor.set(0, 1, 0);
      if (fresh) this.arc.look(pos, vel, this.height, 9.81 + this.ride.flight.k.fall, this.floor);
    }
    const F = this.ride.flight;
    if (this.height > 0.5 || vel.y > 1.5) vel.y -= F.k.fall * dt;
    if (up.y < -0.2 && this.height < 4) { if (!this.c.water) roofDrag(this.p, this.c.spec, dt, pos, up, vel); return; }
    if (k.throttle <= 0.1) this.armed = true;
    this.trimPitch = Arc.trim(this.trimPitch, this.armed || k.throttle < 0 ? -clamp(k.throttle, -1, 1) * F.trim : 0, F.trimRate, dt);
    this.trimBank = approach(this.trimBank, clamp(k.steer, -1, 1) * 0.1, dt * F.trimRate);
    (fresh ? this.arc.aim(dt, this.floor, fwd, aim, this.trimPitch) : aim.copy(this.floor)).addScaledVector(fwd, -this.trimPitch).addScaledVector(right, -this.trimBank).normalize();
    err.crossVectors(up, aim);
    if (up.y < 0) err.copy(fwd).multiplyScalar(1 - up.y);
    err.multiplyScalar((fresh ? 5 * F.k.level : 3) * (this.height < 2 ? 1.3 : 1));
    if (err.length() > 3) err.setLength(3);
    const yr = w.y;
    tilt.set(w.x, 0, w.z).lerp(err, 1 - Math.exp(-dt * (fresh ? 7 : 3)));
    w.x = tilt.x; w.z = tilt.z;
    if (!fresh) { w.y = yr; return; }
    const steer = clamp(k.steer, -1, 1), open = ramp(this.air, 0.1, 0.5);
    let goal = this.carried * 0.6 * (1 - open);
    if (hs > 6) {
      const lean = wrap(yawOf(fwd.x, fwd.z) - yawOf(vel.x, vel.z));
      if (Math.abs(lean) < 1.2) {
        const curve = steer * F.curve(authority) * open;
        turn(vel, curve * dt);
        const lim = F.lead(authority);
        goal += curve + clamp((steer * lim - lean) * 3.5, -1.1, 1.1) * (steer ? open : 0.6 + 0.4 * open);
      }
    } else if (steer) goal = steer * 0.8 * authority;
    w.y = approach(yr, goal, dt * 4.5 * F.k.level);
  }
}
