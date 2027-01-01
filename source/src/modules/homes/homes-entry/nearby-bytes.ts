import type { Motion } from '../../../core/preload-approach.ts';

export const LINGER = 3, SLACK = 30;

const busy = new WeakMap<object, NearbyBytes>();

export class NearbyBytes {
  on = false;
  private since = -Infinity;
  private key: object; private far: number;
  constructor(key: object, far: number) { this.key = key; this.far = far; }

  judge(m: Motion, d: number, t: number, free: boolean) {
    const other = busy.get(this.key);
    if (!free || m.riding || d >= this.far + (this.on ? SLACK : 0) || (other && other !== this)) { this.drop(); return false; }
    if (this.on) return true;
    if (this.since === -Infinity || t < this.since) this.since = t;
    if (t - this.since >= LINGER) { this.on = true; busy.set(this.key, this); }
    return this.on;
  }

  drop() { this.on = false; this.since = -Infinity; if (busy.get(this.key) === this) busy.delete(this.key); }
}

export const DRIVE_FAR = 300, DRIVE_SLACK = 60;
export const DRIVE_HOLD = 1.5, DRIVE_OFF = 4;
const NEARER = 80;

const driving = new WeakMap<object, DriveBytes>();

export class DriveBytes {
  on = false;
  private held = 0; private off = 0; private at = -Infinity; private d = Infinity;
  private key: object;
  constructor(key: object) { this.key = key; }

  judge(m: Motion, x: number, z: number, d: number, t: number, free: boolean) {
    const dt = Math.min(1, Math.max(0, t - this.at));
    this.at = t; this.d = d;
    if (!free || !m.riding || d >= DRIVE_FAR + (this.on ? DRIVE_SLACK : 0)) { this.drop(); return false; }
    const c = m.closing(x, z), other = driving.get(this.key);
    if (this.on) {
      this.off = c < -0.3 * m.speed && m.speed > 2 ? this.off + dt : 0;
      if (this.off > DRIVE_OFF) this.drop();
      return this.on;
    }
    const toward = m.speed > 3 && c > 0.5 * m.speed;
    this.held = toward ? this.held + dt : Math.max(0, this.held - dt);
    if (this.held < DRIVE_HOLD) return false;
    if (other && other !== this) { if (d + NEARER >= other.d) return false; other.drop(); }
    this.on = true; this.off = 0; driving.set(this.key, this);
    return true;
  }

  done() { if (driving.get(this.key) === this) driving.delete(this.key); }
  drop() { this.on = false; this.held = this.off = 0; this.done(); }
}
