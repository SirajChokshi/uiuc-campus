import type { DriveIn, Gearbox, Shift } from '../action/model.ts';
import { Automatic } from '../move-speed/automatic.ts';
import { Flare } from '../move-speed/burnout.ts';
import { clamp, lerp, smoothstep } from '../dsp.ts';
import { Pull, STEPS, breakAt } from '../nfurn/pull.ts';
import type { Tune } from './classes.ts';

export interface Pedal extends DriveIn {
  top?: number;
  handbrake?: boolean;
  braking?: boolean;
  burn?: number;
  auto?: boolean;
}

const GEARS = 6;
const SIXTH = (5 / (GEARS * 1.05)) ** 1.25;
export const spread = (speed: number, top: number) => clamp((Math.max(0, speed) / top) ** 0.8 * GEARS * 1.05, 0, GEARS - 0.001);
const ease = (v: number, to: number, rate: number, dt: number) => v + (to - v) * (1 - Math.exp(-dt * rate));

export class Drivetrain {
  rpm: number;
  rev = 0;
  foot = 0;
  load = 0;
  gear = 0;
  shift: Shift = null;
  changing = 0;
  readonly tune: Tune;
  readonly pull: Pull;
  readonly auto = new Automatic();
  private readonly flare = new Flare();
  private odd = 0;
  private demand = 0; private slip = 0; private loose = 0; private work = 0;
  private left = 0; private span = 1; private hold = 0; private stumble = 0; private held = 0;
  private last = 0; private accel = 0; private strain = 1;
  private first = true; private rising = false;

  constructor(tune: Tune) { this.tune = tune; this.rpm = tune.range.idle; this.pull = new Pull(tune); }

  step(dt: number, p: Pedal, box: Gearbox): Shift {
    const T = this.tune, R = T.range, v = Math.abs(p.speed) || 0, raw = clamp(p.throttle || 0), top = p.top || 45, P = this.pull;
    const gas = P.pedal(dt, raw, v, this.first, !!p.boost, !!p.braking);
    const inner = box.step(dt, p);
    this.foot = this.first ? raw : ease(this.foot, raw, raw > this.foot ? 22 : 12, dt);
    this.demand = this.first ? gas : ease(this.demand, gas, P.demandRate(gas > this.demand), dt);

    const reported = typeof p.rpm === 'number' && typeof p.gear === 'number' && (p.rpm > 0 || p.gear !== 0);
    this.auto.watch(dt, !!p.auto, reported && this.odd <= 10 ? p.gear! : 0, p.speed || 0, p.top, raw, !!p.braking);
    const g = reported ? P.gear(p.gear!, p.top && this.odd < 4 && !this.auto.known ? spread(p.speed || 0, p.top) : -1, !!p.braking || this.accel < -5) : box.gear;
    this.hold -= dt;
    let shift: Shift = null;
    if (!reported) shift = inner;
    else if (!this.first && this.hold <= 0 && g > 0 && this.gear > 0 && Math.abs(g - this.gear) === 1) shift = g > this.gear ? 'up' : 'down';
    this.gear = g; this.shift = shift;
    const going = this.left > 0 && this.rising;
    this.left = Math.max(0, this.left - dt);
    if (shift) { this.rising = shift === 'up'; this.span = this.left = this.rising ? lerp(T.cut * 1.3, T.cut, this.foot) : T.cut * 1.5; this.hold = 0.3; P.shifted(this.rising, g, this.rpm, gas, v); }
    const up = this.left > 0 && this.rising;
    this.changing = up ? breakAt(1 - this.left / this.span) : 0;

    const dv = (v - this.last) / Math.max(dt, 1e-3); this.last = v;
    if (this.first) this.accel = gas * 4;
    else if (Math.abs(dv) < 60 && dt > 0) this.accel = ease(this.accel, dv, 3, dt);
    const moving = smoothstep(3, 8, v);
    this.strain = ease(this.strain, lerp(1, lerp(0.72, 1, smoothstep(0, 2.5, this.accel)), p.air || p.boost ? 0 : moving), 2.5, dt);
    if (this.auto.surge > 0) this.strain = Math.max(this.strain, lerp(0.72, 1, this.auto.surge));

    let target = (reported ? this.auto.revs(T, P, g, v, top, this.demand) : null) ?? this.geared(p, box, v, reported, top);

    this.held = gas > 0.5 && v < 1.5 ? this.held + dt : 0;
    const burn = p.burn ?? 0, revving = !burn && ((p.handbrake && v < 8) || this.held > 0.4);
    const stall = lerp(R.idle, R.hard, lerp(0.6, 0.7, T.sport));
    const want = g < 0 ? 0 : (revving ? lerp(R.easy, R.hard, T.sport) - R.idle : g <= 1 ? stall - R.idle : 0) * smoothstep(0, 0.8, this.foot);
    this.slip = this.first ? want : ease(this.slip, want, want > this.slip ? lerp(5, 8, T.sport) : lerp(2.5, 4, T.sport), dt);
    target = Math.max(target, R.idle + this.slip);

    const span = R.top - R.idle, loose = (p.air ? 0.2 : clamp(p.spin ?? 0) * 0.1) * gas;
    this.loose = ease(this.loose, loose, loose > this.loose ? 6 : 4, dt);
    target = clamp(this.flare.revs(dt, T, target * (1 + P.flare), span * (this.loose + (p.boost ? 0.05 : 0)), p.air ? 0 : burn, gas, !!p.braking), R.idle, R.top);

    if (this.first) { this.rpm = target; this.first = false; }
    else if (up) this.rpm = ease(this.rpm, P.travel(target, 1 - this.left / this.span), 40, dt);
    else this.rpm = ease(this.rpm, target, this.left > 0 ? lerp(9, 18, T.sport) : target > this.rpm ? lerp(9, 14, T.sport) : 6, dt);
    this.rev = clamp((this.rpm - R.idle) / span);

    this.stumble = box.stumbled ? 0.12 : Math.max(0, this.stumble - dt);
    this.work = ease(this.work, gas * T.effort * this.strain, gas > this.work ? 28 : 12, dt);
    this.load = this.work * (1 - lerp(0.5, 0.8, T.sport) * this.changing) * (this.stumble > 0 ? 0.4 : 1);
    P.step(dt, this.load, this.accel, !!p.braking, going && !up && !shift);
    this.load = Math.max(this.load, P.blip) * this.flare.load;
    P.gain *= 1 + 0.08 * this.auto.surge;

    box.rev = this.rev; box.rpm = lerp(box.spec.idle, box.spec.redline, this.rev);
    box.power = this.load; box.cut = up ? this.left : 0; box.blip = P.blip > 0 ? 0.1 : 0; box.lifted = false;
    return shift;
  }

  private geared(p: Pedal, box: Gearbox, v: number, reported: boolean, top: number) {
    const T = this.tune, R = T.range, g = this.gear;
    if (g === 0) return R.idle;
    const press = smoothstep(0.1, 0.9, this.demand);
    const hi = lerp(R.easy, R.hard, press);
    if (g < 0) return lerp(R.idle, lerp(R.roll, R.easy, press), clamp(0.5 * smoothstep(0, 2, v) + 0.5 * (v / 10)) * Math.max(press * 0.6, smoothstep(0, 3, v)));
    let f: number, k = g;
    if (!reported) {
      const G = box.spec.gears, end = G[Math.min(g, G.length) - 1], start = g > 1 ? G[g - 2] * 0.85 : 0;
      f = clamp((v - start) / (end - start)); k = Math.min(g, GEARS);
    } else {
      const x = p.top ? spread(p.speed || 0, p.top) : -1;
      const fits = x >= 0 && Math.abs(x - (g - 0.5)) < 0.56;
      this.odd = clamp(this.odd + (fits ? -1 : 2), 0, 20);
      if (x < 0 || this.odd > 10) { this.pull.along = clamp((p.rpm! - 0.4) / 0.55); return lerp(R.idle, hi, clamp((p.rpm! - 0.15) / 0.8) ** 0.6); }
      f = g === GEARS ? clamp((v / p.top! - SIXTH) / (1.02 - SIXTH)) : clamp(x - (g - 1));
    }
    const end = hi * (k === 1 ? 0.9 : k === GEARS ? 0.97 : 1);
    this.pull.along = f;
    const on = k === 1 ? lerp(R.idle, end, f ** 0.7) : lerp(hi * STEPS[k - 1], end, f);
    const along = clamp(v / (top * 0.6));
    const off = this.pull.overrun(k === 1 ? lerp(R.idle, R.roll, f ** 0.8) : R.roll * lerp(0.97, 1.12, along) * lerp(0.96, 1.04, f), f, k);
    return lerp(off, Math.max(off, on), smoothstep(0, 0.45, this.demand));
  }
}
