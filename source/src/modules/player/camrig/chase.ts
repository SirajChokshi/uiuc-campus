import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { VehicleKind } from '../../vehicles/api.ts';
import { Sweep } from '../nchase/sweep.ts';
import { frameFor, type Frame } from './frames.ts';
import { comfort } from '../nsave/calm.ts';
import { clamp, damp, lerp, ramp, Spring, Track } from './math.ts';
import { Homecoming, Steady } from './steady.ts';
import { Arc } from '../nchase/arc.ts';

export interface Drive {
  kind: VehicleKind;
  length: number;
  height: number;
  yaw: number;
  speed: number;
  vx: number;
  vy: number;
  vz: number;
  boosting: boolean;
  drift?: number;
  airborne?: boolean;
  fallen?: boolean;
  backing?: boolean;
  full?: number;
}

const ZOOM = [1, 1.4, 0.8];
const BACKING = 0.35, SWEEP = 1.6;
const SLIDING = 1.32;
const LEAN = 0.42;

export class Chase {
  frame: Frame = frameFor('sedan', 4.8);
  heading = 0;
  reversing = false;
  dist = 0;
  pitch = 0;
  fov = 60;
  pivot = 0;
  lead = 0;
  pace = 0;
  slide = 0;
  air = 0;

  readonly home = new Homecoming();
  private steady = new Steady();
  private tilt = new Spring();
  private sweep = new Sweep();
  private give = new Spring();
  private surge = 0;
  private was = 0;
  private hush = 0;
  private way = 1;
  private follow = new Track();
  private widen = new Spring();
  private slip = new Spring();
  private lift = new Spring();
  private speediness = new Spring();
  private push = new Spring();
  private zoomed = new Spring();
  private reverse = 0;
  private fresh = true;
  private swing = 0;
  private swinging = false;
  private lean = 0;
  private goal = 0;
  readonly arc = new Arc();

  reset(yaw: number) {
    this.heading = this.goal = this.follow.set(yaw);
    this.steady.set(yaw); this.home.stop(); this.sweep.stop(); this.tilt.set(0); this.give.set(0); this.surge = this.hush = 0;
    for (const s of [this.widen, this.slip, this.lift, this.push]) s.set(0);
    this.reverse = this.slide = this.air = this.lean = this.swing = 0;
    this.reversing = this.swinging = false; this.arc.reset();
    this.fresh = true;
  }

  update(dt: number, d: Drive, zoom: number) {
    const f = (this.frame = frameFor(d.kind, d.length));
    const snap = this.fresh, sp = Math.abs(d.speed), ground = Math.hypot(d.vx, d.vz);
    this.fresh = false;
    const go = (s: Spring, x: number, t: number) => (snap ? s.set(x) : s.to(x, t, dt));
    if (f.calm) return this.calm(dt, d, zoom, f, snap);
    const pace = (this.pace = go(this.speediness, Math.pow(clamp(sp / (d.full || f.full), 0, 1), 0.8), 0.7));

    const raw = d.speed > 2 && ground > 4 ? wrapAngle(d.yaw - yawFromDir(d.vx, d.vz)) : 0;
    const spinning = 1 - ramp(1.5, 2.1, Math.abs(raw)), angle = clamp(raw, -1.3, 1.3);
    const seen = ramp(0.12, 0.42, Math.abs(angle)) * ramp(5, 10, ground);
    const want = (d.drift === undefined ? seen : Math.max(seen, clamp(d.drift, 0, 1) * 0.8)) * spinning * Math.min(1, f.drift);
    this.slide = go(this.slip, want, want > this.slide ? 0.3 : 0.6);
    this.air = go(this.lift, d.airborne ? 1 : 0, d.airborne ? 0.5 : 0.7);

    if (d.speed < -3) this.reverse = Math.min(1.2, this.reverse + dt);
    else if (d.speed > 1 || this.reverse < 1.2) this.reverse = 0;
    const reversing = this.reverse >= 1.2;
    const lean = angle * 0.45 * this.slide * spinning;
    this.lean = snap ? lean : this.lean + (lean - this.lean) * damp(10, dt);
    const target = d.fallen ? this.heading : reversing ? d.yaw + Math.PI : d.yaw - this.lean;
    const off = wrapAngle(target - this.heading);
    if (reversing !== this.reversing || Math.abs(off) > 1.5) { this.swinging = true; this.swing = 1; }
    this.reversing = reversing;
    if (snap || d.fallen) {
      if (!d.fallen) this.heading = wrapAngle(target);
      this.goal = this.follow.set(this.heading);
      this.swinging = false; this.swing = 0;
    } else {
      const step = wrapAngle(target - this.goal);
      this.goal += step;
      if (this.swinging && Math.abs(off) < 0.3) this.swinging = false;
      if (!this.swinging) this.swing = Math.max(0, this.swing - dt * 2);
      if (Math.abs(step) > 6 * dt + 0.2) this.follow.shiftLast(step);
      const time = lerp(lerp(f.slow, f.quick, pace) + this.air * 0.25, 0.5, this.swing);
      this.heading = wrapAngle(this.follow.to(this.goal, time, dt, 0.4 * (1 - this.swing), 14, 2.5));
    }

    const drift = this.slide * f.drift, jolt = this.push.to(0, 0.35, dt);
    let base = (f.base + f.perLength * d.length + f.perHeight * d.height) * ZOOM[zoom];
    if (d.length > 10) base = Math.max(base, d.length / 2 + 6.5);
    this.dist = base + pace * f.stretch + drift * 0.5 + this.air * 0.8 - jolt;
    this.pitch = f.pitch + go(this.zoomed, zoom === 1 ? 0.05 : zoom === 2 ? -0.03 : 0, 0.35) + drift * 0.015 + this.air * 0.05;
    this.fov = f.fov + pace * f.rush + go(this.widen, d.boosting && !d.fallen ? 2.5 : 0, 0.6);
    this.pivot = f.pivot(d.height);
    this.lead = f.lead(d.length);
  }

  private calm(dt: number, d: Drive, zoom: number, f: Frame, snap: boolean) {
    const go = (s: Spring, x: number, t: number, most = Infinity) => (snap ? s.set(x) : s.to(x, t, dt, most));
    const ground = Math.hypot(d.vx, d.vz);
    const rush = Math.pow(clamp(d.speed / (d.full || f.full), 0, 1), 0.8);
    const pace = (this.pace = go(this.speediness, rush, 1.1, 0.4));

    const raw = d.speed > 2 && ground > 4 ? wrapAngle(d.yaw - yawFromDir(d.vx, d.vz)) : 0;
    const spinning = 1 - ramp(1.4, 2.2, Math.abs(raw)), angle = clamp(raw, -1.3, 1.3);
    const seen = ramp(0.1, 0.42, Math.abs(angle)) * ramp(5, 10, ground);
    const want = (d.drift === undefined ? seen : Math.max(seen, clamp(d.drift, 0, 1) * 0.8)) * spinning * Math.min(1, f.drift);
    this.slide = go(this.slip, want, want > this.slide ? 0.45 : 0.8);
    this.air = go(this.lift, d.airborne ? 1 : 0, d.airborne ? 0.7 : 0.9);

    const held = d.backing ?? d.speed < -3;
    if (held && d.speed < -0.8 && d.speed > -14 && -d.speed > ground * 0.85) this.reverse = Math.min(BACKING, this.reverse + dt);
    else if (d.speed > 1 || this.reverse < BACKING) this.reverse = 0;
    const reversing = this.reverse >= BACKING && (this.reversing || snap || this.arc.may(this.heading, this.way, SWEEP, dt));

    const share = 0.55 * ramp(0.03, 0.25, Math.abs(angle)) * ramp(5, 10, ground) * Math.min(1, 0.4 + f.drift);
    const lean = LEAN * Math.tanh((angle * share * spinning) / LEAN);
    this.lean = go(this.tilt, lean, 0.3, 1.6);

    const target = reversing ? d.yaw + Math.PI : d.yaw - this.lean, S = this.steady, W = this.sweep;
    if (snap) {
      this.heading = this.goal = S.set(wrapAngle(target));
      this.swinging = false; this.was = d.speed;
    } else {
      const flip = reversing !== this.reversing;
      let step = wrapAngle(target - this.goal);
      if (flip) {
        if (Math.abs(S.rate) > 0.2) this.way = Math.sign(S.rate);
        else if (!reversing) this.way = -this.way;
        if (Math.abs(step) > 2.6 && Math.sign(step) !== this.way) step += this.way * 2 * Math.PI;
        step += this.arc.pick(this.heading, this.goal + step - S.x, SWEEP, W.going);
        if (this.arc.turned) this.way = this.arc.turned;
        this.goal += step; S.skip(step);
        const left = S.x - this.goal;
        S.set(this.goal);
        W.start(left, SWEEP);
        this.swinging = false;
      } else {
        this.goal += step;
        if (Math.abs(step) > 6 * dt + 0.2) S.skip(step);
      }
      const off = Math.abs(this.goal - S.x);
      if (off > 1.6) this.swinging = true;
      else if (off < 0.2) this.swinging = false;
      const sliding = Math.max(this.slide, ramp(0.12, 0.25, Math.abs(angle)) * ramp(5, 10, ground));
      this.hush = Math.max(sliding, off > 0.3 ? this.hush : this.hush - dt * 1.5);
      const heavy = lerp(1, 0.8, ramp(6, 14, d.length));
      const most = lerp(2 * heavy, SLIDING, ramp(0.1, 0.5, this.hush));
      if (this.swinging) S.to(this.goal, dt, 0, 0, 2.6, 2.4, 5);
      else S.to(this.goal, dt, lerp(f.slow, f.quick, pace) + this.air * 0.1, 0.27, 4.5, most, 6 * heavy);
      if (W.going) W.step(dt);
      this.heading = wrapAngle(S.x + W.out);
    }
    this.reversing = reversing;

    if (dt > 0 && !snap) {
      const acc = (d.speed - this.was) / dt;
      if (Math.abs(acc) < 25) this.surge += (clamp(acc, -12, 8) - this.surge) * damp(5, dt);
      this.was = d.speed;
    }
    const give = go(this.give, d.speed > 1 ? 0.45 * Math.tanh((this.surge < 0 ? this.surge * 0.07 : this.surge * 0.035) / 0.45) : 0, 0.35);

    const jolt = this.push.to(0, 0.4, dt);
    let base = (f.base + f.perLength * d.length + f.perHeight * d.height) * ZOOM[zoom];
    if (d.length > 10) base = Math.max(base, d.length / 2 + 6.5);
    this.dist = base + pace * f.stretch + this.air * 0.4 + give - jolt;
    this.pitch = f.pitch + go(this.zoomed, zoom === 1 ? 0.05 : zoom === 2 ? -0.03 : 0, 0.35) + this.air * 0.03;
    this.fov = f.fov + pace * f.rush + go(this.widen, d.boosting ? 1 : 0, 1);
    this.pivot = f.pivot(d.height);
    this.lead = f.lead(d.length);
  }

  get left() { return this.sweep.going ? Math.abs(wrapAngle(this.goal - this.heading)) : this.home.going ? Math.abs(this.home.outYaw) : Infinity; }

  get calmView() { return !!this.frame.calm; }

  jolt(force: number) {
    if (!comfort.shake) return;
    if (this.frame.calm) this.push.v = Math.min(1.2, this.push.v + clamp(force - 3, 0, 20) * 0.07);
    else this.push.v = Math.min(3, this.push.v + clamp(force, 0, 20) * 0.15);
  }
}
