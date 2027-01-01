import type { Ctx } from '../../../core/types.ts';
import type { Chassis } from '../chassis.ts';
import type { Character } from '../drive/balance.ts';
import { approach, clamp, follow, mix, ramp } from '../drive/tune.ts';
import type { Tune } from '../handling/profiles.ts';
import { footing } from '../handling/steering.ts';
import type { Car } from '../vehicle.ts';

const LOSS = 0.28;
const SHOWER = 0.6, GATHER = 1 / 20, DRAIN = 1 / 30;

export const standing = (rain: number) => (rain <= 0.65 ? SHOWER * ramp(rain, 0.1, 0.65) : mix(SHOWER, 1, ramp(rain, 0.65, 1)));

export function wetShare(v: number, water: number) {
  const fast = ramp(v, 10, 32);
  return mix(0.7, 0.85, fast) + water * mix(0.1, 0.8, fast);
}

export class WetRoad {
  wet = 0; water = 0;
  float = 0;
  grip = 1; brake = 1;
  private seen = -1; private lying = 0; private ground = 1; private at = 0;
  private gas = 0.5; private held = 0; private braked = 0; private shift = 0; private sunk = 0;

  get on() { return this.wet > 0; }

  private settle() { this.gas = 0.5; this.held = this.braked = this.shift = this.sunk = this.float = 0; }

  sense(now: number, wetness: number, rain: number | undefined, ground: number) {
    const w = clamp(Number.isFinite(wetness) ? wetness : 0, 0, 1), dt = now - this.at;
    const want = Math.min(w, standing(rain ?? 0.65));
    if (this.seen < 0 || Math.abs(w - this.seen) > 0.2 || !(dt >= 0 && dt < 2)) { this.lying = want; this.settle(); }
    else this.lying = approach(this.lying, want, dt * (want > this.lying ? GATHER : DRAIN));
    this.seen = w; this.at = now; this.ground = ground;
  }

  step(dt: number, u: Tune, surface: number, v: number, gas: number, brake: number) {
    const paved = this.ground >= 1 && this.seen > 0;
    this.wet = paved ? clamp((1 - surface) / LOSS, 0, 1) : 0;
    if (!this.wet) { if (this.grip !== 1 || this.brake !== 1) { this.water = 0; this.grip = this.brake = 1; this.settle(); } return; }
    this.water = Math.min(this.lying, this.wet);
    const sp = Math.max(0, v), share = wetShare(sp, this.water / this.wet);
    const lost = 0.65 * (1 - footing(u, surface)), slowed = 0.7 * (1 - surface);
    this.grip = (1 - lost * share) / (1 - lost);

    this.held = brake > 0.5 ? this.held + dt : 0;
    const skate = 0.25 * this.water * ramp(sp, 15, 30) * (1 - ramp(this.held, 0.05, 0.35));
    this.brake = ((1 - slowed * (0.3 + 0.62 * share)) / (1 - slowed)) * (1 - skate);
    this.float = follow(this.float, this.water * ramp(sp, 24, 38), 3, dt);
    this.gas = follow(this.gas, Math.max(0, gas), 6, dt);
    this.braked = follow(this.braked, brake, 10, dt);
  }

  get loose() { return 1 - 0.6 * ramp(this.wet, 0, 0.5); }

  budget(dt: number, k: Character, near: number, work: number) {
    if (!this.wet) { this.shift = this.sunk = 0; return 1; }
    const hard = ramp(this.gas, 0.7, 0.95), off = 1 - ramp(this.gas, 0.1, 0.4), pull = 0.4 + 0.6 * work;
    let want = 0;
    if (k.drive === 'front') want -= 0.06 * hard * pull;
    else if (k.drive === 'rear') want -= 0.03 * off + 0.02 * hard;
    else want -= 0.03 * hard * pull;
    want -= 0.06 * this.braked * (k.drive === 'all' ? 0.6 : 1);
    this.shift = follow(this.shift, want * near * this.wet, 6, dt);
    this.sunk = follow(this.sunk, this.float * near, 2.5, dt);
    return this.grip * (1 + this.shift) * (1 - 0.06 * this.sunk);
  }

  slip(k: Character, loaded: number, v: number) {
    if (!this.wet || (k.lift === 0 && k.power === 0)) return 0;
    const hard = ramp(this.gas, 0.7, 0.95), off = (1 - ramp(this.gas, 0.1, 0.4)) * (1 - this.braked);
    const calm = 0.03 + 0.03 * this.float, town = 1 - 0.7 * ramp(v, 16, 30);
    const size = clamp(Math.max(k.tuck, k.swing) / 0.065, 0.5, 1.1);
    let more: number;
    switch (k.drive) {
      case 'front': more = -0.012 * hard; break;
      case 'rear': more = 0.05 * hard * town; break;
      case 'all': more = 0.05 * hard * town; break;
      default: { const never: never = k.drive; return never; }
    }
    return Math.max(0, calm * (k.drive === 'all' ? 0.6 : 1) + more * size) * loaded * this.wet;
  }

  pace(k: Character, lim: number) { return this.wet && k.drive === 'rear' ? mix(lim, 0.2, this.wet) : lim; }
}

export function senseWet(ctx: Ctx, v: Car, c: Chassis) {
  const env = ctx.services?.env, W = c.arcade?.wet;
  if (W && env) W.sense(ctx.time ?? 0, env.wetness ?? 0, env.rain, v.surf ?? 1);
}
