
import { clamp } from '../../nav.ts';

export type Move = 'pit' | 'ram' | 'box' | 'pin';

export interface Rules {
  build: number;
  ramp: number;
  warn: number; warnLate: number;
  turn: number; turnLate: number;
  credit: number;
  pit: number; pitLate: number;
  holds: number;
  boxTop: number;
  box: number;
  wear: number;
}

const NONE: Rules = { build: Infinity, ramp: 1, warn: 1.8, warnLate: 1.8, turn: 0.3, turnLate: 0.3, credit: 0, pit: 0, pitLate: 0, holds: 2, boxTop: 0, box: 0, wear: 0 };

export const RULES: Rules[] = [NONE, NONE,
  { build: 22, ramp: 60, warn: 1.8, warnLate: 1.6, turn: 0.28, turnLate: 0.32, credit: 0.1, pit: 0, pitLate: 0, holds: 2, boxTop: 0, box: 0, wear: 0 },
  { build: 5, ramp: 32, warn: 1.5, warnLate: 1.2, turn: 0.34, turnLate: 0.48, credit: 0.05, pit: 0.8, pitLate: 0.9, holds: 0.3, boxTop: 30, box: 0.7, wear: 0.27 },
  { build: 4.5, ramp: 28, warn: 1.4, warnLate: 1.15, turn: 0.36, turnLate: 0.52, credit: 0.04, pit: 0.85, pitLate: 0.9, holds: 0.25, boxTop: 32, box: 0.8, wear: 0.3 },
  { build: 4, ramp: 25, warn: 1.35, warnLate: 1.1, turn: 0.38, turnLate: 0.54, credit: 0.04, pit: 0.9, pitLate: 0.9, holds: 0.2, boxTop: 34, box: 0.85, wear: 0.34 },
];

export const ENGAGE = { toughness: 1, pitEase: 0.6, holdTime: 1.8 };

export const TUNE = {
  reach: 35,
  early: 0.7,
  quiet: 5,
  keep: 0.6, again: 0.6,
  rest: 4,
  ebb: 0.015,
  relief: 0.02,
  follow: 8,
  after: 3, linger: 1.5,
  pitRest: 7.5, pitAgain: 3,
  ramWear: 0.75,
  spare: 0.4,
  mercy: 6,
  boxBrake: 8,
  grip: 2.5, gripDown: 1.8,
  stall: 12,
};

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export class Pressure {
  level = 0;
  pressed = 0;
  beaten = 0;
  landed = 0;
  rest = 0;
  calm = 0;
  open = 0;

  reset() { this.level = this.pressed = this.beaten = this.landed = this.rest = this.calm = this.open = 0; }

  ramp(stars: number) { return clamp(this.pressed / RULES[stars].ramp + 0.1 * this.beaten, 0, 1); }

  tick(dt: number, stars: number, gap: number, near: number, busy = false) {
    this.rest = Math.max(0, this.rest - dt); this.calm = Math.max(0, this.calm - dt); this.open = Math.max(0, this.open - dt);
    const R = RULES[stars];
    if (!Number.isFinite(R.build)) return;
    if (gap >= TUNE.reach) { this.level = Math.max(0, this.level - TUNE.ebb * dt); return; }
    this.pressed += dt;
    if (busy || this.calm > 0) return;
    const rate = mix(TUNE.early, 1, this.ramp(stars)), close = 1 - 0.5 * clamp((gap - 15) / (TUNE.reach - 15), 0, 1);
    this.level = Math.min(1, this.level + (dt * rate * close * (1 + 0.2 * clamp(near - 1, 0, 2))) / R.build);
  }
  get due() { return this.level >= 1 && this.rest <= 0 && this.calm <= 0; }

  moved(share: number) { this.level = Math.max(0, this.level - share * 10 * TUNE.relief); }
  warn(stars: number) { return mix(RULES[stars].warn, RULES[stars].warnLate, this.ramp(stars)); }
  turn(stars: number) { return mix(RULES[stars].turn, RULES[stars].turnLate, this.ramp(stars)); }
  brake(stars: number) { return mix(4.5, 6, this.ramp(stars)); }
  wheel(stars: number) { return mix(0.7, 1, this.ramp(stars)); }
  pitOdds(stars: number) { return mix(RULES[stars].pit, RULES[stars].pitLate, this.ramp(stars)); }
  mayHold(stars: number) {
    const k = RULES[stars].holds;
    return k <= 1 && this.ramp(stars) >= k;
  }

  beat() { this.beaten++; this.level = TUNE.keep; this.calm = this.rest = TUNE.quiet; this.open = 0; }
  lapse(rest = 0.8) { this.rest = Math.max(this.rest, rest); }
  worn(stars: number, kind: 'pit' | 'ram', was: number) {
    const w = RULES[stars].wear * (kind === 'pit' ? 1 : TUNE.ramWear);
    if (!w) return was;
    const left = was - w;
    if (!this.mayHold(stars)) return Math.min(was, Math.max(left, TUNE.spare));
    return left < w * 0.4 ? 0 : left;
  }
  land(stars: number, left = 1) {
    this.landed++; this.level = TUNE.again; this.rest = TUNE.rest;
    if (!this.mayHold(stars)) return;
    this.open = TUNE.follow; this.level = 1;
    if (left <= RULES[stars].wear * 1.4) this.rest = TUNE.mercy;
  }
  found() { this.rest = Math.max(this.rest, 3); this.open = 0; }
}

export const pitFloor = (ease: number) => 7.5 / clamp(ease, 0.6, 1.5) + 1.5;

export interface Chance {
  speed: number;
  striker: boolean; room: boolean;
  pair: boolean;
  wall: boolean;
  slow: boolean;
  last: Move | null;
  rested?: boolean;
}

export function choose(P: Pressure, stars: number, c: Chance, roll: number, can: (m: 'pit' | 'ram' | 'box') => boolean): Move | null {
  const R = RULES[stars];
  if (!Number.isFinite(R.build)) return null;
  const hold = can('box') && P.mayHold(stars);
  if (c.slow) {
    if (!hold) return null;
    if (c.wall) return 'pin';
    return c.pair ? 'box' : null;
  }
  if (c.speed < 9 || c.speed > 40) return null;
  const box = hold && c.pair && c.speed < R.boxTop;
  if (box && (P.open > 0 || (c.last !== 'box' && roll < R.box))) return 'box';
  if (!c.striker) return box ? 'box' : null;
  const pit = c.room && !c.rested && can('pit') && R.pitLate > 0 && c.speed > pitFloor(ENGAGE.pitEase), ram = can('ram');
  if (!pit) return ram ? 'ram' : box ? 'box' : null;
  if (!ram) return 'pit';
  const odds = P.pitOdds(stars) + (c.last === 'ram' ? 0.3 : 0);
  return (roll * 7.31) % 1 < odds ? 'pit' : 'ram';
}
