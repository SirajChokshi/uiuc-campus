import { clamp } from '../../nav.ts';

export const RANK = 3;
export const BEAT = 0.2;

export const WATCH = { ahead: 70, behind: 28, foot: 45 };
export const CALM = 17, WILD = 27;

export const GAIN = {
  glance: 0.06,
  alike: 0.45,
  speed: 0.85,
  showy: 0.45,
  linger: 0.32,
};
export const KEEN = [1, 0.8, 0.9, 1, 1.1, 1.2];
export const FADE = 0.12;
export const LINGER = { near: 20, grace: 3, still: 1.5, moving: 0.4, slow: 6 };
export const CRASH = { least: 3, low: 0.3, high: 0.75, cop: 1 };

export const LEAK = { reach: 20, one: 0.35, each: 0.12, most: 0.6, loud: 0.15, driver: 0.75, call: 5, floor: 0.3, gain: 0.3 };
export const ALERT = 0.25;

export const COOL = { calm: 1.15, alike: 0.45, watched: 0.5 };
export const PASS = { credit: 0.1, rest: 20, near: 25, gone: 40 };
export const WARN = 0.4;

export const CHECK = { sight: 75, foot: 45, stop: 9, look: 2, stay: 6, give: 25 };

export const OFFER = { count: 2, reach: 90, apart: 12, every: 1.5 };

export type Cause = '' | 'speed' | 'showy' | 'linger' | 'alike' | 'crash' | 'leak';

export interface Glance {
  d: number; reach: number;
  speed: number;
  like: number;
  leak: number;
  showy: number;
  dwelt: number;
  level: number;
  alert: boolean;
}

export const haste = (speed: number) => clamp((speed - CALM) / (WILD - CALM), 0, 1);

export function gain(g: Glance): { rate: number; cause: Cause } {
  if (g.d >= g.reach) return { rate: 0, cause: '' };
  const close = 1 - g.d / g.reach;
  const face = 0.1 + 0.9 * close * close, far = 0.6 + 0.4 * close;
  const alike = GAIN.alike * g.like * g.like * face;
  const leak = LEAK.gain * g.leak * face;
  const speed = GAIN.speed * haste(g.speed) * far;
  const showy = GAIN.showy * g.showy * far;
  const over = clamp((g.dwelt - LINGER.grace) / 1.5, 0, 1);
  const linger = g.d < LINGER.near ? GAIN.linger * over * (0.5 + 0.5 * (1 - g.d / LINGER.near)) * (g.speed < 2 ? LINGER.still : g.speed < LINGER.slow ? 1 : LINGER.moving) : 0;
  const k = (KEEN[g.level] ?? 1) * (1 + g.leak * 0.4) * (g.alert ? 1 + ALERT : 1);
  const rate = (GAIN.glance * face + alike + leak + speed + showy + linger) * k;
  const top = Math.max(alike, leak, speed, showy, linger);
  const cause: Cause = top < 0.05 ? '' : top === speed ? 'speed' : top === linger ? 'linger' : top === showy ? 'showy' : top === alike ? 'alike' : 'leak';
  return { rate, cause };
}

export const jolt = (force: number, cop: boolean) => (cop ? CRASH.cop : force < CRASH.least ? 0 : CRASH.low + (CRASH.high - CRASH.low) * clamp((force - CRASH.least) / 12, 0, 1));

export function leakOf(eyes: number, driver: boolean, loud: boolean) {
  const seen = eyes > 0 ? Math.min(LEAK.most, LEAK.one + LEAK.each * (eyes - 1) + (loud ? LEAK.loud : 0)) : 0;
  return driver ? Math.max(seen, LEAK.driver) : seen;
}

export function cooling(like: number, leak: number, suspicion: number, speed: number) {
  const weak = clamp(Math.max(like, leak * 0.8), 0, 1);
  const base = COOL.calm + (COOL.alike - COOL.calm) * weak;
  const hot = Math.max(clamp((suspicion - 0.3) / 0.5, 0, 1), haste(speed));
  return base + (Math.min(base, COOL.watched) - base) * hot;
}

export const hiddenBy = (like: number, leak: number, suspicion: number) => clamp(0.85 * (1 - 0.7 * like) * (1 - 0.6 * leak) * (1 - 0.6 * suspicion), 0, 1);

export const ADVICE: Record<Cause, string> = {
  '': 'They are eyeing you. Keep driving',
  speed: 'Slow down! They are getting suspicious',
  showy: 'Ease off! You are drawing attention',
  linger: 'Move along before they look closer',
  alike: 'This car looks too familiar. Keep clear',
  crash: 'That crash drew their eye. Get clear',
  leak: 'A witness described this car. Keep clear',
};
