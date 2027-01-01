import { TUNES, type Tune } from '../handling/profiles.ts';
import type { WetRoad } from '../ntraffic2/wet.ts';
import { clamp, ease, follow, mix, ramp } from './tune.ts';
import { Trail } from '../nstairs/trail.ts';

export interface Character {
  tuck: number;
  swing: number;
  lift: number;
  power: number;
  drive: 'front' | 'rear' | 'all';
  pace: number;
  hold: number;
  depth: number;
  carve: number;
}

const c = (tuck: number, swing: number, pace: number, o: Partial<Character> = {}): Character => ({ tuck, swing, lift: swing ? -0.04 : 0.11, power: swing ? 0.04 : 0, drive: swing ? 'rear' : 'front', pace, hold: Infinity, depth: 1, carve: 1, ...o });

const all = (tuck: number, swing: number, pace: number, o: Partial<Character> = {}) => c(tuck, swing, pace, { drive: 'all', lift: 0.04, power: 0.03, ...o });


const TABLE = new Map<Tune, Character>([
  [TUNES.sedan, c(0.07, 0, 1)],
  [TUNES.hatchback, c(0.08, 0, 1.12, { lift: 0.12, hold: 5 })],
  [TUNES.suv, all(0.04, 0.02, 0.9, { hold: 5, depth: 0.9, carve: 1.04 })],
  [TUNES.pickup, c(0, 0.065, 0.88, { lift: -0.05, carve: 1.07 })],
  [TUNES.van, c(0.03, 0, 0.85, { lift: 0.065, hold: 2, depth: 0.88, carve: 1.06 })],
  [TUNES.sports, c(0, 0.065, 1.2, { lift: -0.05, carve: 1.04 })],
  [TUNES.taxi, c(0, 0.055, 0.95)],
  [TUNES.police, all(0.02, 0.04, 1.1, { carve: 1.06 })],
  [TUNES.ambulance, c(0.03, 0, 0.8, { lift: 0.06, hold: 3, depth: 0.9, carve: 1.06})],
  [TUNES.truck, c(0.025, 0, 0.8, { lift: 0.05, carve: 1.08 })],
  [TUNES.firetruck, c(0.025, 0, 0.7, { lift: 0.05 })],
  [TUNES.bus, c(0.025, 0, 0.7, { lift: 0.05 })],
  [TUNES.cart, c(0, 0, 1, { lift: 0 })],
]);

export function characterOf(u: Tune): Character {
  let k = TABLE.get(u);
  if (!k) TABLE.set(u, (k = c(u.balance > 0 ? 0 : 0.05, u.balance > 0 ? 0.05 : 0, clamp(u.agile, 0.7, 1.2))));
  return k;
}

export const looseness = (road: number) => ramp(1 - road, 0.03, 0.2);

export class Balance {
  x = 0;
  rate = 0;
  wet: WetRoad | null = null;
  private readonly body = { x: 0, v: 0 };
  private fed = 0.5; private braked = 0; private set = 0;
  private push = 0.5; private shift = 0; private give = 0;
  private dug = 0;

  reverse() { this.dug = 0; }

  reset() { this.release(); this.fed = this.push = 0.5; this.braked = this.shift = this.dug = 0; }

  private readonly trail = new Trail();

  budget(dt: number, k: Character, brake: number, gas: number, demand: number, v: number, road: number, grounded: boolean, pull = 1) {
    if (!grounded) this.release();
    this.braked = follow(this.braked, brake, brake > this.braked ? 14 : 8, dt);
    this.push = follow(this.push, Math.max(0, gas), 10, dt);
    const planted = k.drive === 'all', loose = looseness(road) * (planted ? 0.6 : 1), near = grounded ? ramp(demand, 0.4, 0.9) * ramp(v, 7, 12) : 0;
    const off = 1 - ramp(this.push, 0.1, 0.4), hard = ramp(this.push, 0.65, 0.95);

    const work = k.lift === 0 && k.power === 0 ? 0 : ramp(pull, 0.4, 0.8) * (1 - 0.8 * ramp(v, 20, 32));
    const part = 1 - hard;

    const braking = near > 0.3 && this.braked > 0.05;
    if (!braking) this.dug = near > 0.3 && hard > 0.5 ? Math.min(1, this.dug + dt) : Math.max(0, this.dug - dt * 4);
    const dug = ramp(this.dug, 0.4, 0.9) * work;
    let want: number;
    if (k.drive === 'front') {
      const size = Math.min(1, k.lift / 0.08), spare = 0.055 * size * work;
      want = (spare * part + Math.max(k.lift - spare, 0.035 * Math.min(1, k.lift / 0.1)) * off) * (1 - 0.6 * this.braked) - 0.06 * size * dug * Math.max(hard, this.braked);
    } else if (k.drive === 'rear') {
      const swing = mix(0.03, 0.06, work), rest = k.power - swing;
      want = k.power * hard * (1 + 0.5 * loose) + rest * part * (1 - this.braked) + Math.min(0, k.lift - rest) * off * (1 - this.braked);
    } else want = k.lift * off * (1 - 0.6 * this.braked) + k.power * hard * (1 + loose);
    want *= near * mix(1, 0.85, ramp(v, 30, 50));
    want += this.trail.grip(dt, k, brake, demand, v, road, grounded);
    this.shift = follow(this.shift, want, mix(k.drive === 'rear' && want > this.shift ? 5 : 9, 4, loose), dt);
    this.give = near > 0.3 && loose > 0 ? Math.min(1, this.give + dt * 0.9) : Math.max(0, this.give - dt * 1.5);
    const cost = mix(0.1, 0.23, ramp(v, 12, 32)) * ramp(v, 5, 12) * (1 + 0.3 * loose) * (planted ? 0.8 : 1);
    const wet = this.wet?.on ? this.wet.budget(dt, k, near, work) : 1, give = loose * (this.wet?.on ? this.wet.loose : 1);
    return wet * (1 + this.shift) * (1 - cost * this.braked) * (1 + give * mix(0.05, -0.02, this.give));
  }

  update(dt: number, k: Character, bend: number, use: number, v: number, gas: number, road: number, on: boolean) {
    this.x = this.trail.apart(this.x);
    const loaded = on ? ramp(use, 0.35, 0.85) * ramp(v, 8, 13) : 0;
    this.fed = follow(this.fed, Math.max(0, gas), 5, dt);
    this.set = loaded > 0.3 ? this.set + dt : Math.max(0, this.set - dt * 3);
    const moved = (k.tuck * (1 - ramp(this.fed, 0.1, 0.35)) * (1 - 0.5 * this.braked) + k.swing * ramp(this.fed, 0.7, 0.95)) * loaded * ramp(this.set, 0.1, 0.4);
    const soft = looseness(road) * (k.drive === 'all' ? 0.6 : 1), loose = 0.085 * soft * loaded * ramp(this.give, 0.15, 0.9) * (this.wet?.on ? this.wet.loose : 1) + (this.wet?.on ? this.wet.slip(k, loaded, v) : 0);
    const want = Math.sign(bend) * Math.min(0.16, moved * mix(1, 0.75, ramp(v, 25, 45)) + loose);
    const was = this.x, S = this.body, back = Math.abs(want) < Math.abs(was) || want * was < 0;
    S.x = was;
    ease(S, want, back ? 7 : mix(6, 4, soft) * (this.wet?.on ? 1.5 : 1), dt);
    const grow = k.swing > 0 ? 0.07 : 0.14, lim = back ? 0.18 : this.wet?.on ? this.wet.pace(k, grow) : grow, step = clamp(S.x - was, -lim * dt, lim * dt);
    this.x = was + step; S.x = this.x; S.v = clamp(S.v, -lim, lim);
    this.rate = step / dt;
    this.x = this.trail.join(dt, k, this.x, bend, use, v, road, on); this.rate += this.trail.rate;
  }

  release() { const x = this.x; this.x = this.rate = this.body.x = this.body.v = this.set = this.give = this.dug = 0; return x; }
}

const SCRUB = 4.3, HOLD = 1, SPENT = 0.8;
export const driveLeft = (scrubbing: number, entry: number) => 1 - mix(0.4, SPENT, entry / Math.max(scrubbing, 1e-6)) * scrubbing;
export const gasScrub = (scrubbing: number, entry: number, v = 0) => (entry * SCRUB + scrubbing * HOLD) * (1 - 0.2 * ramp(v, 19, 25));

export function coastScrub(scrubbing: number, entry: number, engine: number, decel: number, v = 0) {
  if (scrubbing <= 0) return 0;
  const onGas = gasScrub(scrubbing, entry, v) - driveLeft(scrubbing, entry) * engine;
  return clamp(onGas - decel + 0.3, 0, 9) * Math.min(1, scrubbing * 4);
}
