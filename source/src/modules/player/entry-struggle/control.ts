import type { BrawlClip } from '../../characters/api.ts';
import type { Went } from '../brawl/api.ts';
import type { MeleeMove } from '../melee/api.ts';
import { clamp, type Move, type Tier } from '../melee/rules.ts';
import { OPEN, type Space } from './space.ts';
import type { Wrestle } from './wrestle.ts';

export type Control = 'shove' | 'grab' | 'takedown';
export const CONTROLS: readonly Control[] = ['shove', 'grab', 'takedown'];

export interface Hold extends Move {
  control: Control;
  take: string;
  least: number;
  hurt: number;
  reel: number; far: number;
  risk: number;
  settle: number; over: number;
  tight?: boolean;
}

const H = (control: Control, name: MeleeMove, clip: BrawlClip, take: string, t: [lead: number, whip: number, least: number], h: [wear: number, hurt: number, force: number, stop: number], o: Pick<Hold, 'reel' | 'far' | 'risk' | 'settle' | 'over' | 'zone'> & Partial<Move>): Hold =>
  ({ control, name, clip, take, windup: t[0] - t[1], impact: t[0], least: t[2], chain: t[0] + o.settle, recover: t[0] + o.settle - 0.1, total: t[0] + o.over + 0.1,
    damage: h[0], hurt: h[1], force: h[2], stop: h[3], poise: 30, push: o.far, across: 0, heavy: false, ...o });

export const HOLDS: Record<Control, Hold> = {
  shove: H('shove', 'cross', 'body_right', 'enemy_shove', [0.5, 0.14, 0.48], [1.2, 1.05, 0.6, 0.07], { reel: 0.5, far: 1.05, risk: 0.95, settle: 0.55, over: 0.9, zone: 'head', heavy: true }),
  grab: H('grab', 'hook', 'enemy_jab', 'cop_grab', [0.55, 0.16, 0.52], [1.3, 1.0, 0.5, 0.08], { reel: 0.62, far: 0.5, risk: 1.05, settle: 0.65, over: 1.0, zone: 'head', across: -0.9 }),
  takedown: H('takedown', 'uppercut', 'enemy_body', 'cop_takedown', [0.68, 0.22, 0.66], [1.3, 1.4, 0.9, 0.11], { reel: 0.8, far: 1.2, risk: 1.25, settle: 0.6, over: 1.15, zone: 'body', heavy: true }),
};

const close = (h: Hold, o: Partial<Hold>): Hold => ({ ...h, tight: true, across: 0, ...o });
export const CLOSE: Record<Control, Hold> = {
  shove: close(HOLDS.shove, { reel: 0.42, far: 0.4, push: 0.4 }),
  grab: close(HOLDS.grab, { reel: 0.55, far: 0.25, push: 0.25 }),
  takedown: close(HOLDS.takedown, { reel: 0.65, far: 0.4, push: 0.4 }),
};

export function fit(c: Control, S: Space) {
  switch (c) {
    case 'shove': return clamp(0.35 + S.behind / 1.4, 0.35, 1);
    case 'grab': return 1;
    case 'takedown': return S.tight > 0.4 || S.behind < 0.8 ? 0 : (1 - S.tight) * clamp((S.behind - 0.6) / 0.6, 0.3, 1);
    default: { const never: never = c; return never; }
  }
}

export function holdFor(c: Control, S: Space): Hold {
  const cramped = S.tight > 0.5 || (c === 'shove' ? S.behind < 0.7 : c === 'grab' ? Math.max(S.left, S.right) < 1 : fit(c, S) < 0.5);
  return cramped ? CLOSE[c] : HOLDS[c];
}

export const holdOf = (m: Move | null | undefined): Hold | undefined => ((m as Partial<Hold> | null | undefined)?.control ? (m as Hold) : undefined);

export interface Mix {
  share: Record<Control, number>;
  string: number;
  lunge: number;
}
const X = (shove: number, grab: number, takedown: number, string: number, lunge: number): Mix => ({ share: { shove, grab, takedown }, string, lunge });
const MIXES: readonly Mix[] = [
  X(0.6, 0.32, 0.08, 0, 0.68),
  X(0.5, 0.36, 0.14, 0, 0.62),
  X(0.4, 0.38, 0.22, 0.12, 0.57),
  X(0.32, 0.38, 0.3, 0.18, 0.55),
  X(0.25, 0.35, 0.4, 0.24, 0.53),
];
export const mixAt = (stars: number) => MIXES[clamp(Math.round(stars), 1, 5) - 1];
export const starsFor = (level: number | undefined, tier: Tier) => (level !== undefined && level > 0 ? clamp(Math.round(level), 1, 5) : tier.floor >= 0.58 ? 1 : tier.floor >= 0.5 ? 3 : 5);

export interface Tally { n: number; last: Control | null; owed: Record<Control, number>;   forms?: Partial<Record<Control, number>> }
export const tally = (rng: () => number): Tally => ({ n: 0, last: null, owed: { shove: 0, grab: (rng() - 0.5) * 0.3, takedown: (rng() - 0.5) * 0.3 } });

export const FORMS = 3;
export function formFor(d: Drill, c: Control, rng: () => number) {
  const F = (d.tally.forms ??= {}), was = F[c];
  const k = d.form ?? (was === undefined ? (d.only ? 0 : Math.floor(rng() * FORMS) % FORMS) : d.only ? was : (was + 1 + Math.floor(rng() * (FORMS - 1))) % FORMS);
  return (F[c] = k);
}

export interface Drill { tally: Tally;   only?: Control;   then?: Control;   form?: number; keeps?: boolean }

export interface Moment {
  stars: number; counter: boolean; second: boolean; dist: number;
  raised: number;
  breaks?: boolean;
  space?: Space;
}

const AFTER: Record<Control, readonly Control[]> = { shove: ['grab', 'takedown'], grab: ['shove', 'takedown'], takedown: [] };
export const follows = (c: Control) => AFTER[c].length > 0;

export function pickHold(d: Drill, o: Moment, rng: () => number): Control {
  const T = d.tally, M = mixAt(o.stars);
  const S = o.space ?? OPEN;
  let c: Control = 'shove', best = -Infinity, sum = 0;
  for (const k of CONTROLS) sum += M.share[k] * fit(k, S);
  for (const k of CONTROLS) T.owed[k] += (M.share[k] * fit(k, S)) / sum;
  if (d.only) c = d.only;
  else for (const k of CONTROLS) {
    if (o.second && T.last && follows(T.last) && !AFTER[T.last].includes(k)) continue;
    if (fit(k, S) <= 0) continue;
    let s = T.owed[k] + rng() * 0.35;
    if (k === T.last) s -= k === 'takedown' && o.stars >= 5 ? 0.3 : 0.45;
    if (k === 'takedown') {
      if (T.n === 0 && o.stars < 4) continue;
      if (o.raised > 1 || o.breaks) s += 0.25;
      if (o.counter) s += o.dist > 1.5 ? 0.1 : -0.05;
      if (o.second) s -= o.stars >= 4 ? 0.15 : 0.4;
    } else if (k === 'shove') {
      if (T.n === 0 && o.stars < 3) s += 0.5;
      if (o.counter && o.dist < 1.2) s += 0.1;
    }
    if (s > best) { best = s; c = k; }
  }
  T.owed[c] -= 1;
  for (const k of CONTROLS) T.owed[k] = clamp(T.owed[k], -1.2, 1.2);
  T.n++; T.last = c;
  return c;
}

export function leadFor(h: Hold, lead: number, tier: Tier, o: { minded: boolean; stars?: number; counter?: boolean; after?: Hold | null }) {
  const big = h.control === 'takedown' && o.stars ? mixAt(o.stars).lunge : 0;
  const least = Math.max(0.42, big ? Math.min(h.least, big) : h.least, tier.floor);
  const own = (big || h.impact) * tier.lead;
  let s = o.minded ? clamp(lead, own * 0.95, own * 1.1 + 0.3) : lead;
  if (o.counter) s = Math.min(s, own * 0.95);
  s = Math.max(least, s);
  if (o.after) s = Math.max(s, o.after.reel - 0.22 + 0.4);
  return s;
}

export function openingFor(h: Hold, went: Went, usual: number) {
  const k = went === 'evaded' ? 1 : went === 'blocked' ? 0.8 : went === 'miss' ? 0.6 : 0;
  return k ? Math.max(0.6, usual * k * h.risk) : 0;
}

export interface Act {
  hold: Hold;
  lead: number; whip: number;
  went: Went | null;
  over: number;
  x: number; y: number; z: number;
  gap?: number;
  caught?: [number, number];
  form?: number;
  wrestle?: Wrestle;
  turned?: boolean;
}

export const GRIP = 0.34;

export interface Bearing { act: Act | null; t: number; open: boolean;   seed: number;   spun?: { t: number; way: number } }
const bodies = new WeakMap<object, Bearing>();
export const bearingOf = (who: object) => bodies.get(who);
export function bear(who: object): Bearing {
  let b = bodies.get(who);
  if (!b) bodies.set(who, (b = { act: null, t: 0, open: false, seed: 0 }));
  return b;
}
export const release = (who: object) => { bodies.delete(who); };

export interface Caught { wrestle: Wrestle | null;   turn: { t: number; impact: number } | null; x: number; y: number; z: number }
const caught = new WeakMap<object, Caught>();
export const caughtOf = (who: object) => caught.get(who);
export function catcher(who: object): Caught {
  let c = caught.get(who);
  if (!c) caught.set(who, (c = { wrestle: null, turn: null, x: 0, y: 1.2, z: -0.7 }));
  return c;
}
export const letGo = (who: object) => { caught.delete(who); };

const drills = new WeakMap<object, Drill>();
export const drillOf = (f: object) => drills.get(f);
export const enlist = (f: object, t: Tally) => { const d: Drill = { tally: t }; drills.set(f, d); return d; };
