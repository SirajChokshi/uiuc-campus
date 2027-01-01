import type { Ctx } from '../../../core/types.ts';
import type { Chassis } from '../chassis.ts';
import { characterOf, type Character } from '../drive/balance.ts';
import { approach, clamp, follow, mix, ramp, torque } from '../drive/tune.ts';
import type { Tune } from '../handling/profiles.ts';
import type { Car } from '../vehicle.ts';

type Driven = Character['drive'];

const LOSS = 0.28;
const EVEN = 26.8;

const AXLES: Record<Driven, { rest: number; reach: number; spin: number; lasts: number; exit: number }> = {
  front: { rest: 0.3, reach: 0.75, spin: 0.9, lasts: 1.3, exit: 1 },
  rear: { rest: 0.25, reach: 0.65, spin: 1, lasts: 1.6, exit: 1 },
  all: { rest: 0.55, reach: 1, spin: 0.5, lasts: 0.8, exit: 0.7 },
};

const low = (x: number, reach: number) => (x >= reach ? 0 : 1 - (Math.max(0, x) / reach) ** 1.5);

export function extraLoss(d: Driven, top: number, bias: number) {
  const A = AXLES[d], even = Math.min(EVEN, top * 0.8), flat = 0.25 * LOSS;
  let spare = 0, room = 0;
  for (let i = 0; i < 24; i++) {
    const x = (i + 0.5) / 24, t = 1 / torque((x * even) / top, bias), g = low(x, A.reach);
    spare += t * (1 - A.rest);
    room += t * g * (1 + 0.12 * g);
  }
  return spare / room;
}

interface Burning { burnout?: { on: boolean; spin: number } }

export class Traction {
  wet = 0;
  spin = 0;
  private seen = 0; private paved = true;
  private extra = 0; private fitted: Tune | null = null; private fitTop = 0;
  private fresh = 1;
  private burst = 0; private lasts = 1; private pressing = false;
  private owns = false; private other = 0; private driven: Driven = 'front';
  tail = 0;
  steer = 1;

  sense(wetness: number, ground: number) {
    this.seen = Number.isFinite(wetness) ? clamp(wetness, 0, 1) : 0;
    this.paved = ground >= 1;
  }

  private calm() { this.spin = this.burst = this.tail = 0; this.fresh = this.steer = 1; this.pressing = false; }

  step(dt: number, u: Tune, a: number, pull: number, gas: number, v: number, top: number, steer: number, surface: number, able: boolean, from: object) {
    const burning = (from as Burning).burnout;
    this.other = burning?.spin ?? 0;
    this.wet = this.paved && this.seen > 0 ? clamp((1 - surface) / LOSS, 0, 1) : 0;
    const k = this.wet ? characterOf(u) : null;
    this.owns = !!k && able && !burning?.on && u.thrust > 0 && (k.lift !== 0 || k.power !== 0);
    if (!this.owns || !k) {
      if (this.spin || this.tail || this.steer < 1 || this.pressing || this.fresh < 1) this.calm();
      if (k) this.pressing = gas > 0.8;
      return a;
    }
    const d = (this.driven = k.drive), A = AXLES[d], w = this.wet, flat = 0.75 + 0.25 * surface;
    if (this.fitted !== u || Math.abs(this.fitTop - top) > 0.5) { this.fitted = u; this.fitTop = top; this.extra = extraLoss(d, top, u.torque); }
    const x = Math.max(0, v) / Math.min(EVEN, top * 0.8);
    const held = 1 - (1 - flat) * (A.rest + this.extra * low(x, A.reach));

    const hard = gas > 0.8 && a > 0;
    if (hard && !this.pressing) {
      const turning = ramp(Math.abs(steer), 0.25, 0.8);
      const start = 1 - ramp(v, 2, 6), exit = A.exit * turning * (1 - ramp(v, 10, 15));
      const strength = Math.max(start, exit) * this.fresh * ramp(w, 0.25, 0.8);
      if (strength > 0.1) {
        const muscle = ramp(pull / flat, 3.8, 8);
        this.burst = Math.max(this.burst, strength * Math.min(1, A.spin * mix(0.75, 1.15, muscle)));
        this.lasts = A.lasts * mix(0.8, 1.25, muscle);
        this.fresh = 0;
      }
    }
    this.pressing = hard;
    if (!hard) this.fresh = approach(this.fresh, 1, dt * 2.5);
    this.burst = hard ? Math.max(0, this.burst - (dt / this.lasts) * (v > 14 ? 3 : 1)) : 0;
    this.spin = follow(this.spin, Math.min(1, this.burst * 1.4), hard ? 25 : 12, dt);
    if (this.spin < 0.01 && !this.burst) this.spin = 0;

    if (!(a > 0) || !(gas > 0)) return a;
    return (a / flat) * (Math.min(gas, held) / gas);
  }

  sway(dt: number, bend: number, v: number, carried: number, on: boolean) {
    if (!this.spin && !this.tail && this.steer === 1) return bend;
    if (!on) { this.tail = 0; this.steer = 1; return bend; }
    const loose = this.spin * ramp(Math.abs(bend), 0.2, 0.8) * ramp(v, 2, 5) * (1 - ramp(v, 11, 16));
    const want = this.driven === 'rear' ? Math.sign(bend) * clamp(0.15 - Math.abs(carried), 0, 0.12 * loose) : 0, was = this.tail;
    this.tail = approach(was, want, dt * (Math.abs(want) > Math.abs(was) && want * was >= 0 ? 0.35 : 0.22));
    this.steer = follow(this.steer, this.driven === 'front' ? 1 - 0.15 * loose : 1, 8, dt);
    if (this.steer > 0.999 && !this.spin) this.steer = 1;
    return bend * this.steer;
  }

  shown(launch: number, v: number) {
    if (!this.owns) return launch;
    return Math.max(this.other, Math.min(this.spin, mix(1, 0.7, ramp(v, 6, 7.5))));
  }
}

export function senseTraction(ctx: Ctx, v: Car, c: Chassis) {
  const T = c.arcade?.traction, env = ctx.services?.env;
  if (T && env) T.sense(env.weather === 'snow' ? 0 : env.wetness ?? 0, v.surf ?? 1);
}
