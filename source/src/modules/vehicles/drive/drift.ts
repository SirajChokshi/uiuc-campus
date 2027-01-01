import { Pedal } from '../bugwalk/pedal.ts';
import { characterOf, type Character } from './balance.ts';
import { Link } from '../bugwalk/link.ts';
import { approach, clamp, ease, follow, mix, ramp, type DriveTune } from './tune.ts';
import { Momentum } from '../bugwalk/momentum.ts';

export interface DriftOut {
  angle: number; rate: number; push: number;
  close: number; share: number;
}

const uncurve = (x: number) => Math.sign(x) * (Math.sqrt(0.45 * 0.45 + 2.2 * Math.min(1, Math.abs(x))) - 0.45) / 1.1;

const SLOTS = 48, SLOT = 1 / 60;

class Recent {
  private readonly ring = new Float32Array(SLOTS);
  private at = 0; private part = 0; private sum = 0;
  fill(x: number) { this.ring.fill(x); this.at = this.part = this.sum = 0; }
  add(x: number, dt: number) {
    while (dt > 1e-9) {
      const d = Math.min(dt, SLOT - this.part);
      this.sum += x * d; this.part += d; dt -= d;
      if (this.part >= SLOT - 1e-9) { this.ring[this.at] = this.sum / SLOT; this.at = (this.at + 1) % SLOTS; this.part = this.sum = 0; }
    }
  }
  mean(span: number) {
    const n = clamp(Math.round(span / SLOT), 1, SLOTS);
    let s = 0;
    for (let i = 1; i <= n; i++) s += this.ring[(this.at - i + SLOTS) % SLOTS];
    return s / n;
  }
}

export class Slide {
  amount = 0;
  dir = 0;
  kicking = false;
  leaving = false;
  trim = 0;
  readonly out: DriftOut = { angle: 0, rate: 0, push: 0, close: 0, share: 0 };
  private feel?: Character; private top = 1.35;
  reach = 1;
  private readonly keys = new Recent(); private readonly pose = new Recent(); private span = 0.4; private held = 0;
  private into = 0; private idle = 0; private off = 0; private against = 0; private age = 0;
  private grown = 0;
  private readonly link = new Link();
  private wound = 0;
  private gas = 1; private back = 0; private from = 0;
  private early = 0; private down = false; private pulled = 9;
  readonly momentum = new Momentum();
  private readonly bend = { x: 0, v: 0 };
  private readonly lean = { x: 0, v: 0 };
  private readonly pedal = new Pedal();

  reset() {
    this.amount = this.dir = this.trim = this.into = this.idle = this.off = this.against = this.age = this.grown = this.back = this.from = this.wound = 0; this.keys.fill(0); this.pose.fill(0);
    this.gas = 1; this.kicking = this.leaving = false;
    this.out.angle = this.out.rate = this.out.push = 0; this.bend.x = this.bend.v = this.lean.x = this.lean.v = 0;
  }

  update(dt: number, t: DriveTune, steer: number, gas: number, handbrake: boolean, v: number, ok: boolean, analog = false) {
    if (analog) steer = uncurve(steer);
    const F = (this.feel = characterOf(t.base));
    this.top = t.sustain ? mix(1.6, 1.3, ramp(v, 10, 14)) : 1.05;
    this.top *= this.reach;
    const side = Math.abs(steer) > 0.15 ? Math.sign(steer) : 0;
    const fresh = handbrake && !this.down;
    this.pulled = fresh ? 0 : this.pulled + dt;
    this.early = fresh && !side && !this.dir ? 0.2 : Math.max(0, this.early - dt);
    this.down = handbrake;
    const linked = this.link.may(dt, t.sustain, this.dir, side, fresh, handbrake, this.grown, this.leaving, v, gas), may = !this.dir || ((this.dir !== side || this.leaving) && this.pulled < 0.3);
    if ((handbrake || this.early > 0 || linked) && side && ok && t.drift > 0 && v > 6 && (may || linked)) {
      this.early = 0; this.pulled = 9;
      if (this.dir !== side) { this.trim = Math.abs(steer); this.keys.fill(this.trim); this.pose.fill(this.trim); this.held = this.trim; this.grown = this.wound = 0; this.from = v; this.gas = gas > 0.1 ? gas : 0.6; }
      this.dir = side; this.leaving = false; this.idle = this.off = this.against = this.age = this.back = 0; this.momentum.start(t);
    }
    if (!this.dir) return;
    this.age += dt;
    const into = (this.into = clamp(steer, -1, 1) * this.dir);
    this.wound = analog ? Math.max(0, into) : approach(this.wound, Math.max(0, into), dt * (into > this.wound ? 3.6 * Math.min(1.2, F.pace) : 10));

    this.keys.add(into < 0 ? 2 * into : into, dt);
    this.trim = analog ? follow(this.trim, Math.max(0, into), 8, dt) : Math.max(0, this.keys.mean(this.span));
    this.pose.add(Math.max(0, into), dt);
    this.held = analog ? this.trim : follow(this.held, this.pose.mean(0.6), 8, dt);
    this.kicking = handbrake && v > 5 && into > -0.3 && (t.sustain || this.age < 1.1);
    if (gas > 0.1) this.gas = follow(this.gas, gas, 5, dt);
    this.back = approach(this.back, Math.max(0, -into), dt * (into < 0 ? 7 : 3));
    if (!this.leaving) {
      if (into > 0.1) this.grown = Math.min(1, this.grown + dt * 2.4);
      this.idle = into > 0.1 ? 0 : this.idle + dt;
      this.off = this.momentum.step(dt, gas, into, this.trim, this.age, v, t);
      this.against = into < -0.2 ? this.against + dt : Math.max(0, this.against - dt * 2);
      const patience = mix(0.12, Math.max(0.45, this.span + 0.05), ramp(this.grown, 0.3, 0.9));
      const spent = !t.sustain ? this.age > 1.1 : this.age > F.hold;
      if (!ok || v < 5 || this.against > 0.26 || spent || (!this.kicking && (this.idle > patience || this.off > 0.3 || v < 6.5))) this.leaving = true;
    }
    this.amount = approach(this.amount, this.leaving ? 0 : 1, dt * (this.leaving ? 3.5 : 5));
    if (this.leaving && ok && v > 5 && Math.abs(this.lean.x) > 0.03) this.amount = Math.max(this.amount, 0.02);
    if (this.leaving && this.amount === 0) this.reset();
  }

  steer(dt: number, t: DriveTune, v: number, grip: number, ask: number, pull: number, gas: number, handbrake: boolean, rate: number, pose = 0, actual = pose) {
    const o = this.out, d = this.dir, F = this.feel ?? characterOf(t.base);
    if (this.age < dt * 1.5) { this.bend.x = rate; this.lean.x = pose; }
    const deep = t.drift * F.depth * mix(1.08, 0.8, ramp(v, 12, 32));
    const most = this.pedal.arc(Math.min(this.top, (grip * F.carve * (this.kicking ? 1.22 : 1.2 + 0.04 * ramp(v, 20, 27))) / Math.max(7, v)), dt, F, t.sustain, this.age, v, pull, gas, this.top);
    this.span = clamp(mix(0.17, 0.36, ramp(v, 14, 28)) / Math.max(0.3, most), 0.14, 0.7);
    const k = clamp(this.trim, 0, 1), live = Math.max(0, this.into);
    let angle = 0, want = ask;
    if (!this.leaving) {
      const grown = this.momentum.depth(t.sustain ? 0.45 + 0.55 * this.grown : 0.4 + 0.6 * this.grown, this.gas);
      angle = d * deep * grown * (0.35 + 0.65 * this.held) * (0.5 + 0.5 * this.gas) * (1 - 0.5 * this.back);
      const floor = this.kicking ? 0.15 : 0;
      const onset = mix(Math.min(1, (t.sustain ? 0.15 : 0.1) + this.wound), 1, ramp(this.age, 0.4, 0.8));
      const tail = live > 0.05 ? 1 : mix(0.6, 1, ramp(this.grown, 0.4, 1));
      let turn = most * (floor + (1 - floor) * k) * onset * tail * (1 - 0.9 * this.back);
      if (this.age < 0.8 && live > 0.05) turn = Math.max(turn, Math.min(this.top, ask * d * 1.25));
      want = d * this.momentum.arc(turn, t, F, v, grip, k * onset * tail * (1 - 0.9 * this.back), this.top);
    }
    o.rate = ease(this.bend, want, this.link.ease((this.leaving && ask * d < 0 ? 9 : 18) * Math.min(1.2, F.pace), d, this.age, dt), dt);
    const L = this.lean, was = L.x;
    ease(L, angle, (this.leaving ? 12 + 8 * this.back : this.back > 0.1 ? 18 : this.idle > 0.1 ? 14 : 9) * (this.leaving ? Math.max(0.8, F.pace) : Math.min(1.2, F.pace)), dt);
    const grow = (L.x - was) * d, room = (0.25 + 0.8 * Math.max(0, o.rate * d)) * dt;
    if (!this.leaving && was * d >= 0 && grow > room) { L.x = was + d * room; L.v = (d * room) / dt; }
    if (!this.leaving && (L.x - actual) * d > 0.08) L.x = actual + d * 0.08;
    o.angle = L.x;
    const entry = gas > 0.12 ? (1 - ramp(this.age, 0.6, 1.3)) * ramp(v, 10.5, 16) * (handbrake ? 4 : 4.5) : 0;
    const net = mix(-2.6, -0.3, this.gas) - Math.max(0, v - 22) * 0.08 + Math.min(2.4, Math.max(0, Math.min(15.8, this.from) - v) * 1.3) * this.gas * ramp(this.age, 1.2, 1.8);
    let push = (gas > 0.12 ? net : -2.4) - entry * (0.4 + 0.6 * k);
    if (handbrake) push -= gas > 0.12 ? 0.6 + v * 0.03 : 1.2 + v * 0.06;
    if (!t.sustain) push = Math.min(push, -3);
    o.push = this.leaving ? (gas > 0 ? pull * gas * 0.6 - 1 : -1.8) : this.pedal.push(push, dt, t.sustain, this.age, v, gas, this.gas, this.from);
    const miss = o.angle - actual, closing = miss * actual < 0;
    const lim = closing ? 1.0 + 0.6 * this.back : 0.3 + Math.abs(o.rate);
    o.close = clamp(miss * 12, -lim, lim);
    o.share = closing ? 0.18 : 0.4; this.link.shape(o, dt, actual, this.top, this.leaving, k);
    return o;
  }

  excess(body: number) {
    if (this.link.active) return 0;
    const bend = this.out.rate, over = Math.abs(body) - Math.max(this.top * 1.08, Math.abs(bend) + 0.1);
    return over > 0 && body * bend >= 0 ? Math.sign(body) * over : 0;
  }
}
