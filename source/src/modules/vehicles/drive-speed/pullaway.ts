import { clamp, mix, ramp, type DriveTune } from '../drive/tune.ts';
import { Crawl } from '../ncarin2/crawl.ts';

const long = (s: number) => ramp(s, 0.5, 1.0);

export class PullAway extends Crawl {
  private down = 0; private up = 9;
  private pedalWay = 0;
  private lastPress = 0; private lastWait = 9;
  private opens = 9; private over = 1;

  override reset() { super.reset(); this.down = this.pedalWay = this.lastPress = 0; this.up = this.lastWait = this.opens = 9; }

  override asleep(dt: number) { this.up += dt; return super.asleep(dt); }

  override pull(dt: number, age: number, t: DriveTune, a: number, drive: number, raw: number, v: number, accel: number, analog: boolean, free: boolean) {
    const out = super.pull(dt, age, t, a, drive, raw, v, accel, analog, free);
    const way = drive > 0.01 ? 1 : drive < -0.01 ? -1 : 0;
    if (way !== this.pedalWay) {
      if (this.pedalWay) this.lastPress = this.down;
      if (way) this.begin();
      this.down = 0; this.pedalWay = way;
    }
    if (!way) { this.up += dt; return out; }
    this.down += dt;
    if (way < 0 || this.on <= 0 || out >= a) return out;
    const k = ramp(this.down, this.opens, this.opens + this.over);
    return k > 0 ? mix(out, a, k * k * (3 - 2 * k)) : out;
  }

  private begin() {
    const past = clamp(this.lastPress + 0.15, 0.4, 0.95);
    const again = this.lastWait < 2.5 ? long(this.lastWait) * ramp(this.lastPress, 0.15, 0.35) * (1 - ramp(this.lastPress, 1, 1.6)) : 0;
    const fresh = long(this.up) * (1 - again);
    this.opens = mix(past, 0.08, fresh);
    this.over = mix(0.35, 0.22, fresh);
    this.lastWait = this.up; this.up = 0;
  }
}
