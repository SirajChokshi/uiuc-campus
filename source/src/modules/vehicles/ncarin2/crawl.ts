import { approach, clamp, mix, ramp, type DriveTune } from '../drive/tune.ts';

const GONE = 24;
const MEMORY = 2.5;

export class Crawl {
  on = 0;
  private left = 0;
  private held = 0;
  private idle = 0;
  private last = 0;
  private side = 0;
  private wheel = 0;
  private own = true;
  private asked = 0;
  private duty = 0;
  private press = 0;
  private gap = 0.4;
  private share = 1;
  private from = 0;

  reset() { this.own = true; this.on = this.left = this.held = this.idle = this.last = this.side = this.wheel = this.asked = this.duty = this.press = 0; this.gap = 0.4; }

  private get goal() { return Math.min(9, 0.8 + 20 * this.duty ** 3 + 2 * ramp(this.duty, 0.55, 0.95)) + 10 * (1 - this.asked) + 10 * ramp(this.held, 0.55, 1.4) ** 1.5; }

  pull(dt: number, age: number, t: DriveTune, a: number, drive: number, raw: number, v: number, accel: number, analog: boolean, free: boolean) {
    if (age <= dt) this.reset();
    this.own = drive * raw > 0;
    const way = drive > 0.01 ? 1 : drive < -0.01 ? -1 : 0, speed = Math.abs(v);
    if (way !== this.last) {
      if (this.last && free && !analog) {
        const again = this.left > 0 && this.side === this.last;
        const ask = 1 - ramp(this.held, 0.6, 2), entry = again ? 1 : 1 - ramp(this.from, 5, 8);
        if (ask > 0 && entry > 0) {
          if (again) { this.asked = mix(this.asked, ask, 0.6); this.duty = mix(this.duty, this.held / (this.held + this.gap), 0.6); this.share = Math.max(this.share, 1 - ramp(this.from, 5, 8)); }
          else { this.asked = ask; this.share = entry; this.duty = clamp(Math.max(0.15 + 0.6 * this.held, Math.cbrt(this.from / 20)), 0.2, 0.7); }
          this.press = this.held; this.left = MEMORY; this.side = this.last;
        }
      } else if (way) { this.gap = this.idle; this.from = speed; }
      this.held = 0;
    }
    this.last = way;
    if (way) { this.held += dt; this.idle = 0; } else this.idle += dt;
    if (way) this.duty = Math.max(this.duty, this.held / (this.held + Math.max(this.gap, 0.1)));
    else if (this.idle > 0.1) this.duty = Math.min(this.duty, this.press / (this.press + this.idle));
    if ((way && way !== this.side) || this.held > 2 || speed > GONE) this.left = 0;
    else this.left = Math.max(0, this.left - dt);
    const want = free && !analog ? this.share * ramp(this.left, 0, 0.6) * (1 - ramp(this.held, 1, 1.8)) * (1 - ramp(speed, GONE - 8, GONE)) : 0;
    this.on = approach(this.on, want, dt * (want > this.on ? 8 : 6));

    if (!way) return a;
    const sp = Math.max(0, v * way);
    const full = way > 0 ? a : this.back(t, -a, -drive, -raw, sp, accel, analog);
    if (this.on <= 0 || full <= 0) return way * full;
    const most = mix(5, 14, ramp(this.held, 0.45, 1.2)) + 5 * (1 - this.asked);
    const soft = Math.min(full, Math.abs(drive) * clamp(2.4 + 3 * (this.goal - sp), 1, most));
    return way * mix(full, soft, this.on);
  }

  private back(t: DriveTune, was: number, drive: number, raw: number, sp: number, accel: number, analog: boolean) {
    const most = Math.min(t.reversePull, Math.max(accel * 0.95, t.reversePull * 0.75));
    const ease = mix(0.6, 1, ramp(this.held, 0, 0.5));
    const pull = was * (most / t.reversePull) * ease;
    if (!analog || raw >= 0.9) return pull;
    const settle = 0.8 + (t.reverse - 0.8) * ramp(raw, 0.08, 0.9) ** 1.3;
    const ask = Math.max(pull, most * mix(0.45, 1, drive) * ease);
    return ask * (1 - ramp(sp, settle * 0.75, settle));
  }

  pedal(pedal: number, drive: number, brake: number, v: number) {
    if (!this.own || drive === 0 || brake > 0 || Math.abs(v) > 1.5) return pedal;
    return drive * v < 0 && v * drive < -0.04 ? Math.max(pedal, 0.6) : 0;
  }

  coast(was: number, sp: number) {
    if (this.on <= 0 || sp > GONE) return 0;
    const roll = clamp(1.3 + 1.5 * (sp - this.goal), 0.6, 2.6) + 1.8 * ramp(this.idle, 0.7, 1.4);
    return (roll - was) * this.on * (1 - ramp(this.press, 0.6, 1.6)) * (1 - ramp(sp, 9, 14));
  }

  way(v: number, drive: number) {
    if (v < -0.3) return -1;
    if (v > 0.3) return 1;
    if (Math.abs(v) > 0.04) return v < 0 ? -1 : 1;
    return drive < 0 ? -1 : 1;
  }

  wheels(dt: number, was: number, input: number, full: number, hs: number) {
    const slow = 1 - ramp(hs, 3, 6);
    if (slow <= 0) return (this.wheel = was);
    const goal = clamp(input, -1, 1) * Math.min(full, 0.5);
    this.wheel = approach(this.wheel, goal, (Math.abs(goal) < Math.abs(this.wheel) ? 3.4 : 2.8) * dt);
    return mix(was, this.wheel, slow);
  }

  asleep(dt: number) {
    this.left = Math.max(0, this.left - dt); this.idle += dt;
    if (this.left <= 0) this.on = 0;
    return (this.wheel = approach(this.wheel, 0, 3.4 * dt));
  }
}
