import type { HandlingState } from '../../../../vehicles/api.ts';
import type { Felt } from '../../../play-patience/patience.ts';
import { clamp, mix, paceScore } from '../rules.ts';
import { Grudge, ramp, type Grumbles } from '../temper.ts';

export interface Motion { speed: number; yaw: number; handling?: Readonly<HandlingState> }

export const EASY = 8;

export class Feel {
  speed = 0; accel = 0; lateral = 0; drift = 0; scrape = 0;
  boosting = false; rough = false;
  landed = 0;
  private was = 0; private yaw = 0; private calm = 1; private since = 9;

  hush(t = 0.6) { this.calm = Math.max(this.calm, t); this.accel = this.lateral = 0; }

  read(m: Motion, dt: number) {
    if (dt <= 0) return;
    const h = m.handling, turn = Math.atan2(Math.sin(m.yaw - this.yaw), Math.cos(m.yaw - this.yaw));
    let a = h ? h.accel : (m.speed - this.was) / dt, l = h ? h.lateral : (turn / dt) * m.speed;
    if (Math.abs(m.speed - this.was) > 6) this.hush();
    this.was = m.speed; this.yaw = m.yaw; this.speed = Math.abs(m.speed);
    if (m.speed < -0.5) a = -a;
    this.landed = 0;
    if (h) {
      if (h.sinceLanding < this.since && h.sinceLanding < 0.2) this.landed = h.landing;
      this.since = h.sinceLanding;
    }
    this.drift = h?.drift ?? 0; this.scrape = h?.scrape ?? 0; this.boosting = !!h?.boosting;
    if ((this.calm -= dt) > 0) { a = l = 0; this.landed = 0; }
    const k = 1 - Math.exp(-dt * 6);
    this.accel += (clamp(a, -20, 20) - this.accel) * k;
    this.lateral += (clamp(l, -20, 20) - this.lateral) * k;
  }

  strain(limit = EASY) {
    const fore = this.accel < 0 ? -this.accel : this.accel * 0.6;
    return (Math.hypot(fore, this.lateral) / limit) * (1 + clamp((this.speed - 15) / 20, 0, 0.6)) + (this.drift > 0.4 ? 0.6 : 0);
  }
}

export const knock = (force: number) => (force < 6.5 ? 0 : clamp(0.03 + (force - 6.5) * 0.015, 0, 0.18));
const CUSHION = 45;
export class Knocks {
  readonly grudge: Grudge;
  constructor(rng?: () => number, fuse = 1) { this.grudge = new Grudge(rng, { fuse, settle: 8, recover: 1.5 }); }
  take(force: number, now: number): { n: number; felt: Felt } | null {
    const full = knock(force);
    if (full <= 0) return null;
    const felt = this.grudge.note(force < 12 ? ramp(force, 6.5, 12, 24, 44) : ramp(force, 12, 18, 60, 90), now);
    return { n: full * ramp(felt.strain, CUSHION, CUSHION + 30, 0, 1), felt };
  }
  say(lines: Grumbles, felt: Felt) { return this.grudge.say(lines, felt.mood); }
}
export class Sour {
  private held = 0; private at = 0;
  add(n: number, now: number) { this.held = Math.min(0.4, this.now(now) + n); this.at = now; }
  now(t: number) { return this.held * ramp(t - this.at, 10, 90, 1, 0.3); }
  soothe(k: number, t: number) { this.held = this.now(t) * (1 - k); this.at = t; }
}

export class Stretch {
  private g = new Grudge(undefined, { settle: 1.5, recover: 6 }, 100);
  private owed = 0;
  slip(dt: number, over: number, now: number) {
    this.owed += dt * ramp(over, 0, 1, 11, 16);
    if (this.owed < 2) return false;
    const f = this.g.note(this.owed, now);
    this.owed = 0;
    return f.mood === 'done';
  }
  mood(now: number) { return this.g.mood(now); }
  reset() { this.g.clear(); this.owed = 0; }
}
export const thud = (landing: number) => (landing < 4.5 ? 0 : clamp((landing - 4) * 0.025, 0, 0.12));

export class Cargo {
  left = 1; sway = 0;
    give = 1;
  readonly limit: number;
  constructor(limit = EASY) { this.limit = limit; }
  tick(dt: number, f: Feel, bumpy = 0) {
    const over = Math.max(0, f.strain(this.limit) - 1) + Math.max(0, f.speed - 18) * 0.08 + (f.boosting ? 0.4 : 0) + (f.rough && f.speed > 7 ? (f.speed - 7) * 0.06 : 0) + (f.scrape > 0.4 ? 0.5 : 0) + bumpy;
    this.sway = clamp(this.sway + (over > 0 ? (0.7 + over * 2) * dt : -0.6 * dt));
    let lost = thud(f.landed);
    if (this.sway >= 1 && over > 0) lost += Math.min(0.04, 0.01 + over * 0.025) * dt;
    return this.hurt(lost);
  }
  hurt(n: number) { const d = Math.min(this.left, n * this.give); this.left -= d; return d; }
}

export const CRUISE = 14;

export class Radiator {
  heat = 0.25; strain = 0; boiling = false; boils = 0;
    cooled = 1;
  readonly span: number;
  constructor(span = 40) { this.span = span; }
  tick(dt: number, f: Feel) {
    const push = Math.max(0, f.speed - CRUISE) / 6 + Math.max(0, f.accel - 2) * 0.12 + (f.boosting ? 1 : 0);
    let d = (push / this.span) * 1.1 * this.cooled;
    if (f.speed < CRUISE - 1) d -= f.speed < 3 ? 0.07 : 0.025;
    if (this.boiling) d = Math.min(d, 0) - 0.08;
    this.heat = clamp(this.heat + d * dt);
    if (this.heat > 0.75) this.strain = clamp(this.strain + ((this.heat - 0.75) * 0.25 + 0.006) * dt);
    if (!this.boiling && this.heat >= 1) { this.boiling = true; this.boils++; this.strain = clamp(this.strain + 0.16); return 'boil'; }
    if (this.boiling && this.heat < 0.55) { this.boiling = false; return 'calm'; }
    return null;
  }
  get power() { return this.boiling ? 0.55 : mix(1, 0.75, clamp((this.heat - 0.7) / 0.3)); }
}

export class Temper {
  ire = 0.15; fusses = 0; sulk = 0; worn = 0;
    give = 1;
  readonly top: number;
  constructor(top = 17) { this.top = top; }
  tick(dt: number, f: Feel) {
    if (this.sulk > 0) { this.sulk -= dt; this.ire = Math.max(0.3, this.ire - 0.2 * dt); return this.sulk <= 0 ? 'calm' : null; }
    const push = Math.max(0, f.speed - this.top) * 0.03 + Math.max(0, f.strain() - 1.2) * 0.4 + (f.boosting ? 0.15 : 0) + (f.rough && f.speed > 8 ? 0.12 : 0);
    this.ire = clamp(this.ire + (push > 0 ? push * this.give : -0.06) * dt + thud(f.landed) * 2 * this.give);
    if (this.ire > 0.6) this.worn = clamp(this.worn + (this.ire - 0.6) * 0.06 * dt);
    return this.check();
  }
  poke(n: number) { if (this.sulk > 0) return null; const to = this.ire + n * this.give; this.ire = clamp(to); return this.check(to - 1); }
  private check(hard = 0) {
    if (this.ire < 1) return null;
    const k = clamp(hard * 2 + this.worn);
    this.sulk = mix(2.5, 3.5, k); this.fusses++; this.worn = clamp(this.worn + mix(0.08, 0.12, k));
    return 'fuss';
  }
}

export const careGrade = (kept: number, t: number, par: number) => clamp(0.1 + 0.68 * clamp((kept - 0.25) / 0.65) + 0.22 * paceScore(t, par, 0.2));

export const rideGrade = (mood: number, t: number, par: number) => clamp(0.1 + 0.6 * clamp(mood) + 0.32 * paceScore(t, par, 0.1));
