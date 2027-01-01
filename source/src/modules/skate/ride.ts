export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export const GRAVITY = 20;
export const CRUISE = 8.5, FAST = 12, TOP = 16;

export type Ground = 'smooth' | 'rough' | 'loose' | 'soft' | 'water';
export interface Surface { kind: Ground;   drag: number;   pace: number }

const SMOOTH: Surface = { kind: 'smooth', drag: 0.35, pace: 1 };
const ROUGH: Surface = { kind: 'rough', drag: 0.6, pace: 0.93 };
const LOOSE: Surface = { kind: 'loose', drag: 3, pace: 0.68 };
const SOFT: Surface = { kind: 'soft', drag: 4.5, pace: 0.58 };
const WATER: Surface = { kind: 'water', drag: 14, pace: 0 };

export function surfaceOf(key: string): Surface {
  if (/water/.test(key)) return WATER;
  if (/grass|turf|lawn|mulch|sand|soil|lea|moss|snow|field|meadow/.test(key)) return SOFT;
  if (/dirt|gravel|ballast|earth|mud/.test(key)) return LOOSE;
  if (/brick|paver|cobble|sett|wood|plank/.test(key)) return ROUGH;
  return SMOOTH;
}

export const popSpeed = (full: boolean) => (full ? 6.7 : 5.5);
export const LIFT = { accel: 10, time: 0.22 };

export const pushPeriod = (speed: number, hard: boolean) => mix(0.66, 0.6, clamp(speed / 8)) * (hard ? 0.82 : 1);
export const DRIVE_FROM = 0.16, DRIVE_TO = 0.6;

export interface Controls { push: number; brake: number;   steer: number; hard: boolean;   analog?: boolean }
export type Impact = 'none' | 'glance' | 'bump' | 'bail';

export class Ride {
  speed = 0;
  yaw = 0;
  steer = 0;
  turn = 0;
  pushAt = -1;
  pushing = false;
  braking = 0;
  struck = false;
  private period = 0.7;
  private first = false;

  reset(yaw: number, speed = 0) {
    this.yaw = yaw; this.speed = clamp(speed, 0, TOP);
    this.steer = this.turn = this.braking = 0; this.pushAt = -1; this.pushing = this.struck = false;
  }

  turnRate(speed = this.speed) { return speed < 1.5 ? mix(3.4, 3.2, speed / 1.5) : mix(3.2, 1.9, smooth(1.5, 12, speed)); }

  private carve(want: number, dt: number, analog: boolean) {
    const cur = this.steer, same = want * cur >= 0, into = same && Math.abs(want) > Math.abs(cur);
    let rate: number;
    if (!same) rate = 16;
    else if (!into) rate = analog ? 12 : 10;
    else if (analog) rate = 14;
    else {
      const a = Math.abs(cur), deep = mix(4.5, 3, smooth(4, 11, this.speed));
      rate = a < 0.35 ? 12 : mix(deep * 1.3, deep, smooth(0.35, 0.8, a));
    }
    this.steer += clamp(want - cur, -rate * dt, rate * dt);
  }

  roll(c: Controls, s: Surface, grade: number, dt: number, grip = 1, canPush = true) {
    this.struck = false;
    const cap = (c.hard ? FAST : CRUISE) * s.pace * mix(0.45, 1, smooth(0.2, 0.85, c.push));
    this.pushing = false;
    if (this.pushAt < 0 && canPush && c.push > 0.2 && this.speed < cap - 0.2) {
      this.pushAt = 0.06; this.period = pushPeriod(this.speed, c.hard); this.first = true;
    }
    if (this.pushAt >= 0) {
      const was = this.pushAt;
      if (!canPush) this.pushAt = -1;
      else {
        this.pushAt += dt / this.period;
        if (this.first && was < DRIVE_FROM) this.speed += mix(14, 4, clamp(this.speed / cap)) * dt;
        if (was < DRIVE_FROM && this.pushAt >= DRIVE_FROM) this.struck = true;
        if (this.pushAt >= DRIVE_FROM && this.pushAt <= DRIVE_TO) {
          this.pushing = true;
          const room = clamp((cap - this.speed) / 3.5, 0.3, 1) * (c.push > 0.2 ? 1 : 0.6);
          if (this.speed < cap) this.speed = Math.min(cap, this.speed + (c.hard ? 10.5 : 8.8) * room * dt);
        }
        if (this.pushAt >= 1) {
          this.pushAt = c.push > 0.2 && this.speed < cap - 0.2 ? this.pushAt - 1 : -1; this.first = false;
          this.period = pushPeriod(this.speed, c.hard);
        }
      }
    }
    this.braking += ((c.brake > 0.2 && this.speed > 0.05 ? c.brake : 0) - this.braking) * damp(14, dt);
    const slow = CRUISE * s.pace, drag = s.drag > 1 && s.pace > 0 ? s.drag * mix(0.22, 1, smooth(slow * 0.8, slow + 3, this.speed)) : s.drag;
    const loss = drag + 0.0025 * this.speed * this.speed + c.brake * 8.5 + Math.abs(this.steer) * (0.15 + 0.03 * this.speed);
    const pull = clamp(grade, -0.3, 0.3) * (grade > 0 ? 5 : 8);
    this.speed = clamp(this.speed - (loss + (this.speed <= 0 && pull > -drag - 0.6 ? 0 : pull)) * dt, 0, TOP);

    this.carve(c.steer, dt, !!c.analog);
    this.turn = this.steer * this.turnRate() * grip * (s.kind === 'soft' ? 0.85 : 1);
    this.yaw = wrap(this.yaw + this.turn * dt);
  }

  static impact(speed: number, kept: number): Impact {
    if (kept > 0.78 || speed * (1 - kept) < 0.5) return 'none';
    if (kept < 0.4 && speed * (1 - kept) > 6) return 'bail';
    return kept < 0.5 ? 'bump' : 'glance';
  }
}
