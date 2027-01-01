import { Tolerance } from './tolerance/tolerance.ts';
import type { Crime } from './api.ts';
import { calmWanted } from './peaceful-lead/block.ts';

export const THRESHOLDS = [0, 100, 260, 520, 820, 1180];

export const HEAT: Record<Crime, number> = {
  vandalism: 35, trespass: 35, reckless: 45, assault: 80, hit_ped: 100, carjack: 130, hit_police: 180,
};

export interface Response {
  cars: number;
  crew: number;
  speed: number;
  accel: number;
  grip: number;
  run: number;
  sight: number;
  cooldown: number;
  radius: number;
  pressure: number;
  fine: number;
  hold: number;
  flank: number;
  daring: number;
  roadblock: boolean;
  chopper: boolean;
}

export const RESPONSE: Response[] = [
  { cars: 0, crew: 1, speed: 12, accel: 3.5, grip: 4.5, run: 0.3, sight: 45, cooldown: 0, radius: 0, pressure: 0, fine: 0, hold: 3, flank: 0, daring: 0, roadblock: false, chopper: false },
  { cars: 1, crew: 1, speed: 20, accel: 5.2, grip: 7.5, run: 0.62, sight: 50, cooldown: 7, radius: 70, pressure: 12, fine: 15, hold: 4, flank: 0, daring: 0, roadblock: false, chopper: false },
  { cars: 2, crew: 1, speed: 24, accel: 6.2, grip: 9, run: 0.72, sight: 60, cooldown: 10, radius: 90, pressure: 20, fine: 45, hold: 3.3, flank: 0.34, daring: 0.35, roadblock: false, chopper: false },
  { cars: 3, crew: 2, speed: 29, accel: 7, grip: 10.5, run: 0.84, sight: 68, cooldown: 14, radius: 115, pressure: 40, fine: 100, hold: 2.6, flank: 0.6, daring: 0.6, roadblock: true, chopper: false },
  { cars: 4, crew: 2, speed: 34, accel: 8, grip: 12, run: 0.9, sight: 80, cooldown: 19, radius: 140, pressure: 60, fine: 180, hold: 2.3, flank: 0.6, daring: 0.85, roadblock: true, chopper: false },
  { cars: 6, crew: 2, speed: 39, accel: 9, grip: 13, run: 0.93, sight: 90, cooldown: 25, radius: 170, pressure: 90, fine: 300, hold: 2, flank: 0.65, daring: 1, roadblock: true, chopper: true },
];

export function fineFor(level: number, money: number) {
  if (money < 10) return 0;
  return Math.max(0, Math.min(RESPONSE[level].fine, Math.floor(money * 0.4)));
}

export type Verdict = 'ignore' | 'crime';

export class Wanted {
  constructor() { calmWanted(this); }
  heat = 0;
  level = 0;
  readonly tolerance = new Tolerance();
  get mischief() { return this.tolerance.strain; }
  set mischief(v: number) { this.tolerance.strain = v; }
  escape = 0;
  searching = false;
  unseen = 0;
  grace = 0;
  chased = 0;
  standoff = 0;
  gaveUp = false;
  private scene: [number, number] | null = null;
  private closest = Infinity;
  private lastRise = -99;
  private recent = new Map<string, number>();

  once(key: string, now: number, window: number) {
    if (this.recently(key, now, window)) return false;
    if (this.recent.size > 200) for (const [k, v] of this.recent) if (now - v > 120) this.recent.delete(k);
    this.recent.set(key, now);
    return true;
  }

  forget(key: string) { this.recent.delete(key); }

  recently(key: string, now: number, window: number) { return now - (this.recent.get(key) ?? -Infinity) < window; }

  get fatigue() {
    const p = RESPONSE[this.level].pressure;
    return p ? Math.min(1, Math.max(0, (this.chased - p) / p)) : 0;
  }

  get memory() {
    if (!this.level || this.spent || this.gaveUp) return 1;
    const opening = this.chased < 8 ? 1.5 : 0;
    return 1.5 + this.level * 0.5 + opening - this.fatigue;
  }

  afoot = false;
  get spent() { return !this.afoot && this.level > 0 && this.level <= 2 && this.chased > RESPONSE[this.level].pressure * 2.5; }

  judge(severity: number, _witnessed: boolean, mishap = false): Verdict {
    return severity >= (mishap ? 0.85 : 0.6) ? 'crime' : 'ignore';
  }

  add(crime: Crime, now: number) {
    const before = this.level;
    this.heat += HEAT[crime] ?? 80;
    if (this.level === 0) this.heat = Math.max(this.heat, THRESHOLDS[1]);
    if (crime === 'hit_police') this.heat = Math.max(this.heat, THRESHOLDS[2]);
    let next = this.level;
    while (next < 5 && this.heat >= THRESHOLDS[next + 1]) next++;
    if (before > 0 && next > before) {
      next = now - this.lastRise < 6 ? before : before + 1;
      if (next < 5) this.heat = Math.min(this.heat, THRESHOLDS[next + 1] - 1);
    }
    this.heat = Math.min(this.heat, THRESHOLDS[5] + 200);
    this.tolerance.clear();
    this.escape *= 0.4;
    this.resume();
    this.chased *= crime === 'reckless' || crime === 'hit_ped' ? 0.8 : 0.3;
    if (next === before) return false;
    this.level = next;
    this.lastRise = now;
    if (before === 0) this.begin();
    return true;
  }

  private begin() { this.resume(); this.grace = 16; this.unseen = 0; this.escape = 0; this.chased = 0; this.searching = false; }

  set(level: number, now: number) {
    const l = Math.max(0, Math.min(5, Math.round(level) || 0));
    if (!l) return this.clear();
    if (!this.level) this.begin();
    this.resume();
    this.level = l; this.heat = THRESHOLDS[l]; this.escape = 0; this.chased = 0; this.lastRise = now; this.tolerance.clear();
  }

  clear() { this.resume(); this.tolerance.clear(); this.heat = this.level = this.escape = this.unseen = this.grace = this.chased = 0; this.searching = false; }

  private resume() { this.standoff = 0; this.gaveUp = false; this.scene = null; this.closest = Infinity; }

  strayed(x: number, z: number) { return this.scene ? Math.hypot(x - this.scene[0], z - this.scene[1]) : Infinity; }

  press(dt: number, x: number, z: number, radius: number, gap: number, barred: boolean, caught: boolean) {
    if (!this.level) return false;
    if (this.gaveUp) { if (caught) this.resume(); return false; }
    const away = this.strayed(x, z) > radius;
    if (caught) { this.standoff = 0; this.scene = [x, z]; this.closest = gap; return false; }
    if (away) {
      if (!barred) this.standoff = 0;
      this.scene = [x, z]; this.closest = gap;
    } else if (gap < this.closest - 3) { this.closest = gap; this.standoff = 0; return false; }
    if (this.grace > 0 || this.searching) return false;
    this.standoff += dt;
    if (this.standoff < 10 + this.level * 3) return false;
    this.gaveUp = true; this.scene = [x, z];
    return true;
  }

  tick(dt: number, seen: boolean, rate: number, hiding: boolean, fleeing = true) {
    if (!this.level) return false;
    if (this.grace <= 0 && fleeing) this.chased += dt;
    const minor = this.level <= 2;
    if (seen) {
      this.unseen = 0; this.grace = 0; this.searching = false;
      this.escape = Math.max(0, this.escape - dt * (minor ? 0.15 : 0.4));
      return false;
    }
    this.unseen += dt;
    if (this.grace > 0 && !hiding) { this.grace -= dt; return false; }
    this.grace = 0;
    if (this.unseen < this.memory && !hiding) return false;
    this.searching = true;
    const span = this.gaveUp ? 4 : RESPONSE[this.level].cooldown;
    this.escape = Math.min(1, this.escape + (dt * (this.gaveUp ? 1 : rate)) / span);
    return this.escape >= 1;
  }
}

export function pedHitSeverity(speed: number, light: boolean) {
  if (light) return speed < 6 ? 0 : 0.4;
  if (speed < 4) return 0.1;
  if (speed < 11) return 0.5;
  return 0.9;
}

export function ramSeverity(speed: number, police: boolean) {
  if (speed < (police ? 6 : 8)) return 0.1;
  if (speed < (police ? 13 : 20)) return 0.5;
  return 0.8;
}
