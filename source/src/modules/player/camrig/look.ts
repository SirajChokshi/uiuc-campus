import { stickLook, type Tuning } from '../../../core/ninput/tuning.ts';
import { WheelGuard } from '../keys-camera/wheel.ts';
import { clamp, ramp, rampArea } from './math.ts';

export interface LookSource {
  blocked: boolean;
  sensitivity: number;
  invertY: boolean;
  stickX: number;
  stickY: number;
  tuning?: Tuning;
  controls?: { wheeling?: boolean } | null;
}

const KEY_RATE = 2.6, KEY_START = 0.45, KEY_RISE = 0.15;
const STICK_X = 3.3, STICK_Y = 2.2, BOOST = 1.3, BOOST_RISE = 0.5, BOOST_FALL = 0.15;

export class Look {
  x = 0;
  y = 0;
  private key = 0;
  private press = 0;
  private held = 0;
  private way = 0;
  private wheel = new WheelGuard();

  reset() { this.key = this.press = this.held = 0; }

  read(dt: number, i: LookSource, mx: number, my: number, key: number) {
    const gain = clamp(i.sensitivity, 0.1, 5), flip = i.invertY ? -1 : 1, W = this.wheel;
    const wheeling = !!i.controls && W.read(!!i.controls.wheeling, i.stickX, i.stickY, key);
    if (wheeling) mx = my = 0;
    if (wheeling || W.key) key = 0;
    const most = 300 * clamp(dt * 60, 1, 3);
    this.x = clamp(mx, -most, most) * 0.0026 * gain;
    this.y = clamp(my, -most, most) * 0.0024 * gain * flip;
    if (dt <= 0) return this;

    const dir = Math.sign(key);
    if (dir !== this.key) { this.key = dir; this.press = 0; }
    if (dir) {
      this.x += key * KEY_RATE * (KEY_START * dt + (1 - KEY_START) * rampArea(this.press, KEY_RISE, dt));
      this.press = Math.min(1, this.press + dt / KEY_RISE);
    }

    const still = i.blocked || wheeling || W.stick, sx = still ? 0 : i.stickX, sy = still ? 0 : i.stickY, m = Math.hypot(sx, sy);
    if (m > 0) {
      const curve = 0.3 + 0.7 * Math.pow(Math.min(1, m), 1.5), own = stickLook(i, gain, flip);
      const full = Math.abs(sx) > 0.9 ? 1 : 0;
      if (Math.sign(sx) !== Math.sign(this.way)) this.held = 0;
      this.way = sx;
      let boost: number;
      if (full) { boost = rampArea(this.held, BOOST_RISE, dt); this.held = Math.min(1, this.held + dt / BOOST_RISE); }
      else {
        const fall = Math.min(dt, this.held * BOOST_FALL), end = Math.max(0, this.held - dt / BOOST_FALL);
        boost = ((this.held + end) / 2) * fall; this.held = end;
      }
      const level = 1 - 0.7 * ramp(0.55, 0.9, Math.abs(sx) / m) * (1 - ramp(0.3, 0.6, Math.abs(sy)));
      this.x += sx * curve * own.x * (STICK_X * dt + BOOST * boost);
      this.y += sy * curve * level * STICK_Y * dt * own.y;
    } else this.held = 0;
    return this;
  }
}
