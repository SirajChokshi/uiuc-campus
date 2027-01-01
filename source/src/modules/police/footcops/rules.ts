import { clamp } from '../nav.ts';
import { RESPONSE, type Wanted } from '../wanted.ts';

export type Entry = 'follow' | 'check' | 'hide';

export interface Doorstep {
  level: number;
  everSeen: boolean;
  sinceSeen: number;
  responding: boolean;
  gap: number;
  off: number;
}

export const grace = (level: number) => (level >= 3 ? 3.5 : 2.5);

export const watched = (level: number, sinceSeen: number, everSeen: boolean) => level >= 1 && everSeen && sinceSeen < grace(level);

export function entryFor(d: Doorstep): Entry {
  if (watched(d.level, d.sinceSeen, d.everSeen)) return 'follow';
  if (d.level >= 3 && !d.everSeen && d.responding && d.gap <= 60 && d.off <= 60) return 'check';
  return 'hide';
}

export const crewFor = (level: number, how: Entry) => (how === 'check' || level <= 1 ? 1 : 2);

export function delayFor(gap: number, level: number, how: Entry = 'follow') {
  const run = clamp(gap / 7, 2.5, 7);
  if (how === 'check') return 7 + run * 0.5;
  return Math.min(level <= 2 ? 9 : 11, run + (5 - level) * 0.8);
}

export function gripFor(level: number, n: number, speed: number) {
  if (!n) return 0;
  if (level >= 3) return (speed < 2 ? 1 : 0.45) * (1 + 0.3 * Math.min(2, n - 1));
  return (speed < 2 ? 1 : speed < 5.5 ? 0.3 : 0.1) * (1 + 0.3 * Math.min(2, n - 1));
}

export const finds = (away: number, movedOn: boolean) => !movedOn && away < 22;


export type Standoff = 'give up' | 'cordon' | 'besiege';

export const answerTo = (level: number): Standoff => (level >= 4 ? 'besiege' : level === 3 ? 'cordon' : 'give up');

export const SIEGE = 40, WARN = 30;

export const CORDON_RATE = 0.5;

export const cordonFor = (level: number) => RESPONSE[level].cooldown / CORDON_RATE;

export function drag(w: Wanted, dt: number, t: number, span: number) {
  w.escape = Math.max(0, t / span - dt / 4);
}
