import { clamp } from '../nav.ts';

export interface Pressure {
  top: number;
  edge: number;
  accel: number;
  grip: number;
  sight: number;
  cling: number;
  wear: number;
  gap: number;
  front: number;
}

export const PRESSURE: Pressure[] = [
  { top: 0, edge: 0, accel: 0, grip: 0, sight: 0, cling: 0, wear: 1, gap: 13, front: 0 },
  { top: 48, edge: 10, accel: 11, grip: 14.5, sight: 210, cling: 5, wear: 0.34, gap: 9, front: 10 },
  { top: 54, edge: 10, accel: 12, grip: 15.5, sight: 230, cling: 6, wear: 0.2, gap: 12, front: 6 },
  { top: 58, edge: 11, accel: 12.5, grip: 16.5, sight: 260, cling: 6, wear: 0.45, gap: 9, front: 5 },
  { top: 63, edge: 13, accel: 14, grip: 18, sight: 280, cling: 7, wear: 0.6, gap: 8.5, front: 4 },
  { top: 68, edge: 14, accel: 15, grip: 19, sight: 300, cling: 8, wear: 0.8, gap: 8, front: 3.5 },
];

export function chaseSpeed(level: number, base: number, speed: number, gap: number, fatigue: number) {
  const p = PRESSURE[level];
  const want = Math.max(speed, 14) + p.edge + clamp(gap - 30, 0, 100) * 0.15;
  return Math.max(base, Math.min(p.top * (1 - fatigue * 0.3), want) * (1 - fatigue * 0.2));
}

export function drain(gap: number, offStreet: boolean, shake = 0, adrift = 0) {
  const far = gap < 70 ? 1 : 1 + (gap - 70) / 60;
  return far * (offStreet ? 1.8 : 1) * (1 + shake * 6) * (1 + clamp((adrift - 35) / 25, 0, 3));
}

export class Cling {
  left = 1;
  tick(dt: number, level: number, seen: boolean, gap = 0, offStreet = false, shake = 0, fatigue = 0, adrift = 0) {
    const span = (PRESSURE[level].cling || 1) * (1 - fatigue * 0.6);
    if (seen) { this.left = Math.min(1, this.left + (dt * 2) / span); return false; }
    if (this.left <= 0 || gap > 200) { this.left = 0; return false; }
    this.left = Math.max(0, this.left - (dt * drain(gap, offStreet, shake, adrift)) / span);
    return this.left > 0;
  }
}

const EASY = { blind: 5, sight: 0.35, head: 0.25, rate: 1.5, carry: 0.5 };
export const SLIP = [
  EASY, EASY, EASY,
  { blind: 4, sight: 0.55, head: 0.05, rate: 1.2, carry: 0.25 }, { blind: 4, sight: 0.6, head: 0.05, rate: 1.2, carry: 0.25 }, { blind: 2, sight: 0.85, head: 0, rate: 1, carry: 0.15 },
];

export const SHAKE = [Infinity, 2.2, 4.6, 10.6, 11.8, 14];

export type Move = 'corner' | 'slide' | 'reverse' | 'shortcut';

const KEEP = 160, FADE = 150;

export const tired = (seconds: number, level = 2) => 1 - clamp((seconds - 45) / 40, 0, 1) * (level >= 3 ? 0.2 : 0.4);

export class Evasion {
  score = 0;
  off = -1;
  rest = 0;
  was: [number, number] = [0, 0];
  private yaw = NaN;
  private last = 0;
  private prev = 0;
  private since = 999;
  private idle = 0;
  private away = 0;
  private cut = false;
  private slid = 0;
  private jolt = 0;
  private style = 0;
  ease = 1;
  private late = 0;

  gain(level: number, n: number) { this.score = Math.min(this.score + n, SHAKE[level] * this.ease - 0.05); this.idle = 0; }

  reset() { this.score = 0; this.off = -1; this.yaw = NaN; this.last = this.prev = 0; this.since = 999; this.idle = 0; this.jolt = 0; this.style = 0; this.away = 0; this.cut = false; this.slid = this.late = 0; }
  share(level: number) { return clamp(this.score / (SHAKE[level] * this.ease), 0, 1); }
  found(level: number, carry = 0) { this.reset(); this.rest = 3; if (carry && SHAKE[level] < Infinity) this.score = carry * SHAKE[level] * this.ease; }

  shaken(seconds = 1) { this.jolt = Math.max(this.jolt, seconds); this.last = 0; this.slid = this.late = 0; }

  tick(dt: number, level: number, vx: number, vz: number, offStreet: boolean, sliding = false): Move | null {
    if (this.off >= 0) { this.off += dt; return null; }
    const sp = Math.hypot(vx, vz), run = sp * dt;
    this.since += run; this.idle += run;
    if (this.idle > KEEP) {
      const plain = Math.max(0, this.score - this.style - run / FADE);
      this.style = Math.max(0, this.style - run / (FADE * 4));
      this.score = plain + this.style;
    }
    this.slid = sliding ? 2 : Math.max(0, this.slid - dt);
    this.late -= dt;
    if ((this.rest -= dt) > 0) { this.yaw = NaN; return null; }
    if (sp < 4) { if (this.slid <= 0) this.yaw = NaN; return null; }
    if ((this.jolt -= dt) > 0) { this.yaw = NaN; this.slid = 0; return null; }
    this.away = offStreet ? this.away + run : Math.max(0, this.away - run * 2);
    if (this.away === 0) this.cut = false;
    const yaw = Math.atan2(vx, vz), from = Number.isNaN(this.yaw) ? yaw : this.yaw;
    this.yaw = from;
    const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)), side = Math.sign(d);
    let move: Move | null = null, gain = 0, fresh = false;
    if (this.away > 12) this.yaw = yaw;
    else if (Math.abs(d) > 1.05) {
      if (this.since > 45) {
        const slid = this.slid > 0, back = side === this.prev && this.since < 300;
        move = slid ? 'slide' : back ? 'reverse' : 'corner';
        gain = (slid ? 2.4 : 1) + (back ? 1.2 : 0);
        this.last = this.prev = side; this.since = 0; this.slid = 0; this.late = slid ? 0 : 0.8;
      } else if (side === this.last) { fresh = true; move = 'reverse'; gain = this.slid > 0 ? 1.8 : 1.2; if (this.slid > 0) this.style += gain; this.slid = this.late = 0; this.last = this.prev = 0; this.since = 0; }
      else this.last = 0;
      this.yaw = yaw;
    } else this.yaw += clamp(d, -0.1, 0.1) * (run / 60);
    if (!move && sliding && this.late > 0) { fresh = true; this.late = this.slid = 0; move = 'slide'; gain = 1.4; }
    if (!move && this.away > 40 && !this.cut) { this.cut = true; this.last = this.prev = 0; this.since = 0; move = 'shortcut'; gain = 1.6; }
    if (!move) return null;
    if (!fresh) this.was = [Math.sin(from), Math.cos(from)];
    if (move === 'slide') this.style += gain;
    this.score += gain; this.idle = 0;
    if (this.score >= SHAKE[level] * this.ease - 1e-6) this.off = 0;
    return move;
  }

}

export function lost(off: number, gap: number, dark: number, speed: number, level: number) {
  const wait = 0.5 + level * 0.5;
  if (off < wait || speed < 2.5) return false;
  return (dark > 0 && gap > 15) || gap > 55 || off > wait + 4.5;
}
