
import type { Crime } from '../api.ts';

export type Notice = 'none' | 'bystander' | 'officer';

export const TRIFLE = 0.15;
export const LIMIT = 100;
export const SETTLE = 4, RECOVER = 1.6;

const mishap = (c: Crime) => c === 'reckless' || c === 'hit_ped';

export const grave = (c: Crime) => (mishap(c) ? 0.85 : 0.7);

export function weight(c: Crime, severity: number, who: Notice) {
  if (who === 'none' || severity < TRIFLE) return 0;
  const top = grave(c);
  if (severity >= top) return LIMIT;
  const k = Math.max(0, (severity - 0.5) / (top - 0.5));
  const base = severity * 125 * (1 + k * k * 0.5);
  if (who === 'bystander') return base;
  return c === 'assault' || c === 'hit_police' ? LIMIT : Math.min(92, base * 1.25);
}

export class Tolerance {
  strain = 0;
  private quiet = 0;

  update(dt: number) {
    if (this.strain <= 0) return;
    this.quiet += dt;
    if (this.quiet > SETTLE) this.strain = Math.max(0, this.strain - RECOVER * Math.min(dt, this.quiet - SETTLE));
  }

  note(c: Crime, severity: number, who: Notice) {
    const w = weight(c, severity, who);
    if (w <= 0) return false;
    this.strain += w; this.quiet = 0;
    if (this.strain < LIMIT) return false;
    this.clear();
    return true;
  }

  clear() { this.strain = 0; this.quiet = 0; }
}

const ramp = (v: number, a: number, b: number, lo: number, hi: number) => lo + (hi - lo) * Math.min(1, Math.max(0, (v - a) / (b - a)));

export function ramWeight(stepped: number, speed: number, police: boolean) {
  if (stepped !== 0.5) return stepped;
  return police ? ramp(speed, 6, 13, 0.4, 0.6) : ramp(speed, 8, 20, 0.4, 0.65);
}
export function hitWeight(stepped: number, speed: number) {
  return stepped === 0.5 ? ramp(speed, 4, 11, 0.42, 0.65) : stepped;
}
export const BUMP = 0.29;
export const wreckWeight = (k: number) => Math.min(0.45, 0.21 * k);

const SAID: Record<'drive' | 'foot' | 'wreck', [string[], string[]]> = {
  drive: [['Hey, watch the road!', 'Slow it down!', 'Eyes up, driver!'], ['Watch it! You will hit somebody!', 'Slow that thing down!']],
  foot: [['Hey! Knock it off!', 'Take it easy over there!'], ['Back off, right now!', 'I am watching you. Walk away.']],
  wreck: [['Watch where you are going!', 'Careful with that!'], ['Stop wrecking things!', 'You are paying for that!']],
};

export function remark(c: Crime, strain: number, roll: number): string | null {
  const cross = strain > 70;
  if (!cross && roll < 0.45 - strain / 200) return null;
  const set = SAID[c === 'vandalism' ? 'wreck' : mishap(c) ? 'drive' : 'foot'][cross ? 1 : 0];
  return set[Math.floor(roll * 997) % set.length];
}
