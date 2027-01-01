import type { Anim, Character } from '../../characters/api.ts';
import { RUN_FROM } from './drive.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Glide {
  offset = 0;
  grade = 0;
  private shown = NaN;
  private vel = 0;
  private landed = 0;
  private rise = 0;
  private run = 0;

  reset() { this.offset = this.grade = this.rise = this.run = this.vel = 0; this.shown = NaN; this.landed = 0; }
  release() { this.grade = this.rise = this.run = this.vel = 0; this.landed = 0.06; }

  absorb(rise: number, run: number, dt: number) {
    if (this.landed > 0) return;
    const keep = Math.exp(-(run * 1.6 + dt * 1.5));
    this.rise = this.rise * keep + clamp(rise, -0.5, 0.5);
    this.run = this.run * keep + run;
    this.grade = clamp(this.rise / Math.max(this.run, 0.3), -1, 1);
  }

  update(y: number, speed: number, grounded: boolean, dt: number) {
    if (!(Math.abs(y - this.shown) < 1.2)) { this.shown = y; this.vel = 0; }
    else if (!grounded) {
      this.vel = 0;
      this.shown = y + this.offset * Math.exp(-18 * dt);
      if (Math.abs(this.shown - y) < 0.002) this.shown = y;
    } else if (this.landed > 0) {
      this.landed -= dt;
      this.shown = y + this.offset * Math.exp(-18 * dt);
      if (Math.abs(this.shown - y) < 0.002) this.shown = y;
    } else if (dt > 0) {
      const along = this.grade * speed;
      this.shown += along * dt;
      const w = Math.abs(y - this.shown) < 0.02 ? 14 : 18, x = this.shown - y, e = Math.exp(-w * dt), c = this.vel + w * x;
      this.vel = (this.vel - w * c * dt) * e;
      this.shown = clamp(y + (x + c * dt) * e, y - 0.3, y + 0.22);
    }
    return (this.offset = this.shown - y);
  }
}

interface AirHook { air?(vy: number, opts?: { airtime?: number; gravity?: number }): void }

export class Legs {
  pace = 0;
  striding = false;
  private held = 0;
  private stuck = false;
  private launch = 0;
  private c: AirHook;
  private clip: number;

  constructor(c: Character, jumpClip: number) { this.c = c as Character & AirHook; this.clip = jumpClip; }
  reset() { this.pace = this.held = this.launch = 0; this.striding = this.stuck = false; }

  measure(hs: number, dt: number) {
    const s = Math.min(hs, 12);
    this.pace += (s - this.pace) * (1 - Math.exp(-(s > this.pace ? 60 : 30) * dt));
  }

  air(jumped: boolean, t: number, vy: number, airtime: number, gravity: number): Anim {
    if (this.c.air) { this.c.air(vy, jumped ? { airtime, gravity } : { gravity }); return jumped ? 'jump' : 'fall'; }
    return jumped && (t < Math.max(this.clip, airtime) + 0.3 || vy > -6) ? 'jump' : 'fall';
  }

  name: 'walk' | 'run' | 'sprint' = 'walk';
  speed = 0;

  ground(want: number, dt: number, quick = false) {
    const p = this.pace, pushing = want > 0;
    this.held = pushing ? this.held + dt : 0;
    const fresh = !this.striding;
    if (!pushing) this.stuck = false;
    else if (p > 0.6) this.stuck = false;
    else if (this.held > 0.2 && p < 0.25) this.stuck = true;

    if (pushing && !this.stuck) this.striding = true;
    else if (this.stuck) this.striding = false;
    else if (this.striding) this.striding = p > 0.5;
    else this.striding = p > 1;
    if (!this.striding) return false;

    const asRun = pushing && want >= RUN_FROM;
    const named = asRun ? Math.max(p, want) : p;
    this.name = named < RUN_FROM ? 'walk' : named < 5.8 ? 'run' : 'sprint';
    this.speed = Math.max(p, pushing ? 0.6 : 0.5);
    if (fresh) this.launch = 0.3;
    this.launch = Math.max(0, this.launch - dt);
    if (asRun && !this.c.air && (this.launch > 0 || quick)) this.speed = Math.max(this.speed, fresh ? 2.9 : 2.5);
    return true;
  }
}
