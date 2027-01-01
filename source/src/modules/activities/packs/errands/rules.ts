import type { Anim } from '../../../characters/api.ts';
import { grade } from '../../missions/career.ts';

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));

export function shuffle<T>(list: readonly T[], rng: () => number): T[] {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export class Bag {
  private left = new Map<readonly string[], string[]>();
  private last = new Map<readonly string[], string>();
  private rng: () => number;
  constructor(rng: () => number) { this.rng = rng; }
  draw(list: readonly string[]): string {
    let a = this.left.get(list);
    if (!a?.length) {
      a = shuffle(list, this.rng); this.left.set(list, a);
      const n = a.length - 1;
      if (n > 0 && a[n] === this.last.get(list)) [a[0], a[n]] = [a[n], a[0]];
    }
    const q = a.pop()!; this.last.set(list, q);
    return q;
  }
}


export const MAIL_PACE = 7.5, MAIL_STOP = 5;

export interface Order { seq: number[]; len: number }
export function bestOrder(legs: number[][], after: (i: number) => number = () => -1): Order {
  const n = legs[0]?.length ?? 0;
  let best: Order = { seq: [], len: Infinity };
  const seq: number[] = [];
  const walk = (from: number, len: number) => {
    if (len >= best.len) return;
    if (seq.length === n) { best = { seq: [...seq], len }; return; }
    for (let i = 0; i < n; i++) {
      if (seq.includes(i)) continue;
      const pre = after(i);
      if (pre >= 0 && !seq.includes(pre)) continue;
      seq.push(i); walk(i + 1, len + legs[from][i]); seq.pop();
    }
  };
  walk(0, 0);
  return best;
}

export interface MailPlan {
  seq: number[];
  relay: [number, number] | null;
  urgent: number;
  due: number[];
  ideal: number;
  limit: number;
}

export function planMail(legs: number[][], n: number, rng: () => number, relay: boolean): MailPlan {
  const count = legs[0].length, plain = bestOrder(legs);
  let link: [number, number] | null = null, order = plain;
  if (relay && count >= 3) {
    const opts: { link: [number, number]; o: Order }[] = [];
    for (let a = 0; a < count; a++) for (let b = 0; b < count; b++) {
      if (a === b) continue;
      const o = bestOrder(legs, (i) => (i === b ? a : -1));
      if (o.seq.indexOf(a) <= 1 && o.seq.indexOf(b) >= 1 && o.len <= plain.len * 1.3 + 40) opts.push({ link: [a, b], o });
    }
    const twist = opts.filter((q) => q.o.len > plain.len + 1);
    const pool = twist.length && (n > 0 || twist.some((q) => q.o.len < plain.len * 1.15)) ? twist : opts;
    const k = pool[Math.floor(rng() * pool.length)];
    if (k) { link = k.link; order = k.o; }
  }
  const slack = n <= 0 ? 1.3 : 1.2, pad = n <= 0 ? 14 : 10;
  const due = new Array<number>(count).fill(0);
  let at = 0, t = 0;
  for (const i of order.seq) { t += legs[at][i] / MAIL_PACE + MAIL_STOP; at = i + 1; due[i] = Math.ceil(t * slack + pad); }
  const urgent = order.seq.find((i) => !link?.includes(i)) ?? order.seq[0];
  return { seq: order.seq, relay: link, urgent, due, ideal: t, limit: Math.ceil(t * 2 + 40) };
}

export function tipShare(left: number, due: number) {
  if (left <= 0) return 0;
  return 0.5 + 0.5 * clamp(left / Math.max(10, due * 0.25));
}
export const mailScore = (onTime: number, total: number) => grade(total ? onTime / total : 0, 0.5, 0.74);


export const BALLOONS = [
  { name: 'red', css: '#e23b3b', hex: 0xd8262c, shape: 'heart' },
  { name: 'blue', css: '#3d8bff', hex: 0x1f6fe5, shape: 'round' },
  { name: 'yellow', css: '#ffd23f', hex: 0xf5c518, shape: 'star' },
  { name: 'green', css: '#46c86a', hex: 0x2fa851, shape: 'long' },
] as const;
const SHAPE = { heart: 'heart balloon', round: 'round balloon', star: 'star balloon', long: 'long balloon' };
export const balloonName = (i: number) => `${BALLOONS[i].name} ${SHAPE[BALLOONS[i].shape]}`;

export const ACTS: { id: string; anim: Anim; doing: string; label: string; moves?: boolean }[] = [
  { id: 'dance', anim: 'dance', doing: 'is dancing', label: 'Dancing' },
  { id: 'call', anim: 'phone_call', doing: 'is on a phone call', label: 'On a phone call' },
  { id: 'sit', anim: 'sit_ground', doing: 'is sitting on the ground', label: 'Sitting on the ground' },
  { id: 'cheer', anim: 'cheer', doing: 'is cheering with both arms up', label: 'Cheering, arms up' },
  { id: 'pace', anim: 'walk', doing: 'is pacing back and forth', label: 'Pacing back and forth', moves: true },
];

export interface Guest { balloon: number; act: number }
export interface Ticket { guest: number; clue: string; tricky: boolean }

const alike = (g: Guest, balloon: number | null, act: number | null) => (balloon === null || g.balloon === balloon) && (act === null || g.act === act);

export function clueFor(crowd: Guest[], i: number, tricky: boolean, actFirst: boolean): string | null {
  const g = crowd[i], act = ACTS[g.act].doing, b = balloonName(g.balloon);
  const fits = (x: number | null, y: number | null) => crowd.filter((o) => alike(o, x, y)).length;
  if (fits(g.balloon, g.act) !== 1) return null;
  const byColor = fits(g.balloon, null) === 1, byAct = fits(null, g.act) === 1;
  if (!tricky) {
    if (byAct && (actFirst || !byColor)) return `the guest who ${act}`;
    if (byColor) return `the guest with the ${b}`;
    return null;
  }
  return byColor || byAct ? null : `the guest with the ${b} who ${act}`;
}

export function partyCrowd(size: number, orders: number, rng: () => number, easy = true) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const all: Guest[] = shuffle(BALLOONS.flatMap((_, balloon) => ACTS.map((_a, act) => ({ balloon, act }))), rng);
    const crowd: Guest[] = [], lone = Math.floor(rng() * BALLOONS.length), solo = Math.floor(rng() * ACTS.length);
    for (const g of all) {
      if (crowd.length >= size) break;
      if (ACTS[g.act].moves && crowd.filter((o) => o.act === g.act).length >= 2) continue;
      if (easy && attempt < 150 && ((lone === g.balloon && crowd.some((o) => o.balloon === lone)) || (solo === g.act && crowd.some((o) => o.act === solo)))) continue;
      crowd.push(g);
    }
    const tickets: Ticket[] = [];
    for (let k = 0; k < orders; k++) {
      const tricky = !(easy && k === 0);
      const options = crowd.map((_g, guest) => ({ guest, clue: clueFor(crowd, guest, tricky, rng() < 0.5), tricky }))
        .filter((t): t is Ticket => !!t.clue && !tickets.some((o) => o.guest === t.guest));
      if (!options.length) break;
      tickets.push(options[Math.floor(rng() * options.length)]);
    }
    if (tickets.length === orders) return { crowd, tickets };
  }
  const crowd: Guest[] = [{ balloon: 0, act: 0 }, { balloon: 1, act: 1 }, { balloon: 1, act: 2 }, { balloon: 2, act: 1 }, { balloon: 2, act: 2 }, { balloon: 3, act: 2 }, { balloon: 3, act: 3 }];
  const tickets = [0, 1, 3, 4, 6].slice(0, orders).map((guest, k) => ({ guest, clue: clueFor(crowd, guest, k > 0, false)!, tricky: k > 0 }));
  return { crowd, tickets };
}
export const STRIKES = 4, MISS_SECONDS = 8, FIZZ_SECONDS = 35;
export const partyScore = (misses: number, fresh: number) => clamp([1, 0.72, 0.52, 0.3][Math.min(3, misses)] - (misses ? 0 : 0.15) * (1 - fresh));


export type RoverMood = 'cruise' | 'boost' | 'tired' | 'blocked';
export interface RoverBrain { mood: RoverMood; t: number; charge: number; speed: number; calm: number; flee: number; seen: number }
export const newBrain = (): RoverBrain => ({ mood: 'cruise', t: 0, charge: 1, speed: 0, calm: 0, flee: 0, seen: 0 });

export const ROVER = { cruise: 5.4, far: 3, boost: 8.2, tired: 2.2, reach: 2.8, front: 5, rest: 3.5 };

export function bolt(b: RoverBrain, secs: number) { Object.assign(b, { mood: 'boost', t: 0, charge: 1, speed: Math.max(b.speed, 4), flee: secs }); }

export function driveRover(b: RoverBrain, gap: number, ahead: number, side: number, dt: number, heat = 1): RoverMood | null {
  const was = b.mood;
  b.t += dt; b.calm -= dt; b.flee -= dt;
  const enter = (m: RoverMood) => { b.mood = m; b.t = 0; b.seen = 0; };
  const barring = b.flee <= 0 && b.calm <= 0 && ahead > 0.8 && ahead < ROVER.front && Math.abs(side) < 1.8;
  switch (b.mood) {
    case 'cruise':
      b.charge = clamp(b.charge + dt * 0.3);
      if (barring) enter('blocked');
      else if (gap < 14 && b.calm <= 0 && b.charge > 0.6) enter('boost');
      break;
    case 'boost':
      if (b.flee <= 0) b.charge = clamp(b.charge - (dt / (4 * heat)) * (gap < 10 ? 1.3 : gap < 20 ? 1 : 0.7));
      if (barring) enter('blocked');
      else if (b.charge <= 0) enter('tired');
      else if (gap > 45 && b.t > 1 && b.flee <= 0) enter('cruise');
      break;
    case 'tired':
      if (gap < ROVER.reach + 4) b.seen += dt;
      b.charge = clamp((b.seen / ROVER.rest) * 0.6);
      if (barring) enter('blocked');
      else if (b.seen > ROVER.rest || b.t > 12) { b.charge = 0.6; enter('boost'); }
      break;
    case 'blocked':
      if (b.t > ROVER.rest) { enter('cruise'); b.calm = 3; }
      break;
    default: { const never: never = b.mood; return never; }
  }
  const leash = clamp((gap - 10) / 20);
  const top = b.mood === 'boost' ? (b.flee > 0 ? ROVER.boost : ROVER.boost + (4.6 - ROVER.boost) * leash) * heat
    : b.mood === 'tired' ? ROVER.tired * (1 - 0.5 * leash) : b.mood === 'blocked' ? 0 : (ROVER.cruise + (ROVER.far - ROVER.cruise) * clamp((gap - 14) / 14)) * heat;
  const acc = top < b.speed ? (b.mood === 'blocked' ? 14 : 6) : 9;
  b.speed += clamp(top - b.speed, -acc * dt, acc * dt);
  return b.mood === was ? null : b.mood;
}

export const grabbable = (b: RoverBrain) => b.flee <= 0 && (b.mood === 'tired' || b.mood === 'blocked');
export const roverScore = (seconds: number, par: number) => grade(seconds, par * 1.7, par);
