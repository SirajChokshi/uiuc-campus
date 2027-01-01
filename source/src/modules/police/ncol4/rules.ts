import { clamp } from '../nav.ts';

export interface Heat {
  squad: number;
  pace: number;
  gap: number;
  rest: number; wind: number;
  wear: number;
  shake: number;
  tire: number; breath: number; ready: number;
  cling: number;
  blind: number; head: number; carry: number;
  first: number;
}

const H = (squad: number, pace: number, gap: number, first: number, rest: number, wind: number, wear: number, shake: number, tire: number, breath: number, ready: number, cling: number, blind: number, head: number, carry: number): Heat =>
  ({ squad, pace, gap, first, rest, wind, wear, shake, tire, breath, ready, cling, blind, head, carry });

export const HEAT: Heat[] = [
  H(0, 0, 10, 99, 99, 1.5, 0, Infinity, 99, 0, 1, 0, 0, 0, 0),
  H(1, 0.4, 6, 8, 13, 1.5, 0.4, 3.6, 12, 8, 0.4, 1.5, 5, 0.3, 0.5),
  H(1, 0.6, 5, 7, 11, 1.4, 0.45, 5.2, 13, 8, 0.5, 2.5, 5, 0.3, 0.5),
  H(2, 0.95, 4.5, 6, 6, 1.25, 0.65, 12.5, 17, 7, 0.65, 4, 4, 0.25, 0.35),
  H(3, 1.05, 4, 5, 5, 1.15, 0.75, 18, 22, 6.5, 0.8, 5, 4, 0.25, 0.35),
  H(3, 1.1, 4, 5, 4.5, 1.1, 0.8, 21, 22, 6, 0.75, 6, 3, 0.2, 0.3),
];

export function topSpeed(level: number, cruise: number, sprint: number, gap: number, fatigue = 0) {
  const k = HEAT[level], steady = cruise + (sprint - cruise) * k.pace;
  const hurry = clamp((gap - 10) / 30, 0, 1) * (level <= 2 ? 6 : 8);
  return (steady + hurry) * (1 - fatigue * (level <= 2 ? 0.25 : 0.15));
}

export const stationSpeed = (speed: number, ahead: number, top: number) => clamp(speed + ahead * 0.9, 0, Math.max(top, 0));

export const turnRate = (speed: number) => clamp(13 / Math.max(speed, 1), 1.1, 2.6);

export type Trick = 'cut' | 'duck' | 'hop' | 'weave' | 'dodge';
export const TRICKS: Record<Trick, string> = { cut: 'Sharp turn', duck: 'Ducked out of sight', hop: 'Nice hop', weave: 'Threaded through', dodge: 'Dodged the grab' };
const WORTH: Record<Trick, number> = { cut: 1, duck: 1.8, hop: 0.6, weave: 0.5, dodge: 1.6 };
const AGAIN: Record<Trick, number> = { cut: 1.5, duck: 4, hop: 5, weave: 2.5, dodge: 0 };

export class Slip {
  score = 0;
  off = -1;
  open = false;
  ease = 1;
  gained = 0;
  settle = 0;
  private ago: Record<Trick, number> = { cut: 99, duck: 99, hop: 99, weave: 99, dodge: 99 };
  private yaw = NaN;
  private run = 0;
  private idle = 0;
  private hidden = 0;
  private same = 0;
  private rest = 0;

  reset(carry = 0, level = 1) {
    this.score = carry * (Number.isFinite(HEAT[level].shake) ? HEAT[level].shake : 0);
    this.off = -1; this.open = false; this.ease = 1; this.settle = 0; this.gained = 0;
    for (const k in this.ago) this.ago[k as Trick] = 99;
    this.yaw = NaN; this.run = this.idle = this.hidden = this.same = 0; this.rest = carry ? 3 : 0;
  }
  need(level: number) { return HEAT[level].shake * this.ease; }
  share(level: number) { return this.off >= 0 ? 1 : Number.isFinite(this.need(level)) ? clamp(this.score / this.need(level), 0, 1) : 0; }

  gain(t: Trick, level: number): Trick | null {
    const need = this.need(level);
    if (this.off >= 0 || this.rest > 0 || !Number.isFinite(need) || this.ago[t] < AGAIN[t]) return null;
    if (t === 'cut' && this.settle > 0) return null;
    let worth = WORTH[t];
    if (t === 'cut') { if (!this.open) worth *= Math.max(0.5, 1 - this.same * 0.15); this.same++; } else if (t !== 'weave') this.same = 0;
    if (t === 'dodge') { this.settle = 2; if (this.ago.cut < 2) worth -= WORTH.cut; }
    this.ago[t] = 0; this.idle = 0;
    const add = worth * (this.open ? 1.5 : 1);
    this.score += add; this.gained = add / need;
    if (this.score >= need - 1e-6) this.off = 0;
    return t;
  }

  add(share: number, level: number) {
    const need = this.need(level);
    if (this.off >= 0 || this.rest > 0 || !Number.isFinite(need)) return false;
    this.score += share * need; this.gained = share; this.idle = 0;
    if (this.score >= need - 1e-6) this.off = 0;
    return true;
  }

  tick(dt: number, level: number, vx: number, vz: number, seen: boolean): Trick | null {
    for (const k in this.ago) this.ago[k as Trick] += dt;
    this.settle = Math.max(0, this.settle - dt);
    if (this.off >= 0) { this.off += dt; return null; }
    this.rest -= dt; this.idle += dt;
    if (this.idle > 8) this.score = Math.max(0, this.score - dt * 0.2);
    const sp = Math.hypot(vx, vz);
    let t: Trick | null = null;
    if (seen) this.hidden = 0;
    else if (sp > 3) { const was = this.hidden; this.hidden += dt; if (was < 0.8 && this.hidden >= 0.8) t = 'duck'; }
    if (sp > 4) {
      const yaw = Math.atan2(vx, vz);
      if (Number.isNaN(this.yaw)) this.yaw = yaw;
      this.run += sp * dt;
      const d = Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw));
      if (Math.abs(d) > 1.05) { if (this.run > 25) { this.run = 0; t ??= 'cut'; } this.yaw = yaw; }
      else this.yaw += d * Math.min(1, (sp * dt) / 40);
    }
    if (this.share(level) >= 1 && this.rest <= 0) { this.off = 0; return t ?? 'cut'; }
    return t && this.gain(t, level);
  }
}

export const lost = (off: number, gap: number, dark: number, speed: number) => off > 1 && speed > 3 && ((dark >= 0.4 && gap > 8) || (off > 3.5 && gap > 20) || off > 8);

export interface Reach {
  d: number;
  vx: number; vz: number;
  steer: number;
  hop: boolean; brake: boolean; sprint: boolean;
}

export interface GrabEvents<C> { wind(c: C): void; hit(c: C): void; miss(c: C): void }

const LUNGE = 0.4;

export class Grab<C> {
  now: { c: C; phase: 'wind' | 'lunge' | 'hold'; t: number; level: number; side: number; hx: number; hz: number; v0: number; away: number; hard: number; burst: number; beat: boolean; fresh: boolean } | null = null;
  rest = 0;
  worn = 0;
  private ev: GrabEvents<C>;
  constructor(ev: GrabEvents<C>) { this.ev = ev; }

  reset() { this.now = null; this.rest = 0; this.worn = 0; }
  get coming() { return !!this.now && this.now.phase !== 'hold'; }
  get holding() { return this.now?.phase === 'hold'; }
  get fuse() { const n = this.now; return n && n.phase === 'wind' ? clamp(1 - n.t / HEAT[n.level].wind, 0, 1) : 0; }
  spill(level: number) { this.worn = Math.min(1, this.worn + HEAT[level].wear * 0.8); if (this.worn > 0.92) this.worn = 1; }
  private end(k = 1) { if (this.now) this.rest = HEAT[this.now.level].rest * k; this.now = null; }
  cancel() { if (this.now) this.end(0.5); }

  start(c: C, level: number, side: number, r: Reach) {
    const sp = Math.hypot(r.vx, r.vz) || 1;
    this.now = { c, phase: 'wind', t: 0, level, side, hx: r.vx / sp, hz: r.vz / sp, v0: sp, away: 0, hard: 0, burst: 0, beat: false, fresh: !r.sprint };
    this.ev.wind(c);
  }

  update(dt: number, r: Reach | null, ok: boolean, keen = 0) {
    this.rest -= dt;
    const n = this.now;
    if (!n || !r) { this.worn = Math.max(0, this.worn - dt / 150); return; }
    n.t += dt;
    if (!ok) { if (n.phase === 'hold' && this.worn >= 1) this.worn = 0.7; this.end(0.5); return; }
    const sp = Math.hypot(r.vx, r.vz), wind = HEAT[n.level].wind;
    if (n.phase === 'hold') {
      if (n.t > (this.worn >= 1 ? 3 : 1.4) || r.d > 7) { if (this.worn >= 1) this.worn = 0.7; this.end(); }
      return;
    }
    if (n.t > 0.2 || n.phase === 'lunge') {
      n.away = r.steer * -n.side > 0.5 ? n.away + dt : Math.max(0, n.away - dt * 2);
      n.hard = r.brake ? n.hard + dt : 0;
      n.burst = n.fresh && r.sprint ? n.burst + dt : 0;
      if (n.away > 0.35 || r.hop || (n.hard > 0.4 && sp < n.v0 - 4) || (n.burst > 0.5 && sp > n.v0 + 0.6)) n.beat = true;
      if (n.phase === 'lunge' && sp > 3 && (r.vx * n.hx + r.vz * n.hz) / sp < 0.6) n.beat = true;
    }
    if (n.phase === 'wind') {
      if (sp > 3) { n.hx = r.vx / sp; n.hz = r.vz / sp; }
      if (!r.brake && !n.burst) n.v0 += (sp - n.v0) * Math.min(1, dt * 2);
      if (r.d > 14) { this.end(0.4); return; }
      if (n.t < wind) return;
      if (r.d > 4 && !n.beat && n.t < wind + 1) return;
      n.phase = 'lunge'; n.t = 0;
      return;
    }
    if (n.beat) { if (n.t > 0.2) { this.ev.miss(n.c); this.end(0.8 - keen * 0.4); } return; }
    if (r.d < 3.2 && n.t > 0.15) {
      n.phase = 'hold'; n.t = 0;
      this.worn = Math.min(1, this.worn + Math.min(0.85, HEAT[n.level].wear + keen * 0.35));
      if (this.worn > 0.92) this.worn = 1;
      this.ev.hit(n.c);
    } else if (n.t > LUNGE + 0.3) { this.ev.miss(n.c); this.end(0.6 - keen * 0.3); }
  }
}
