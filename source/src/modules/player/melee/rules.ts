import type { BrawlClip, BrawlTiming } from '../../characters/api.ts';
import type { MeleeDifficulty, MeleeMove, MeleeOutcome } from './api.ts';

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const yawOf = (dx: number, dz: number) => Math.atan2(-dx, -dz);

export interface Move {
  name: MeleeMove; clip: BrawlClip;
  windup: number; impact: number; chain: number; recover: number; total: number;
  damage: number; poise: number;
  force: number;
  stop: number;
  push: number;
  across: number;
  zone: 'head' | 'body';
  heavy?: boolean;
  take?: string;
  style?: Style;
}
export type Style = 'drive' | 'swing' | 'dig' | 'rise' | 'rush' | 'leap';

const M = (name: MeleeMove, clip: BrawlClip, t: [number, number, number, number, number], h: [number, number, number, number, number], across = 0, zone: 'head' | 'body' = 'head', heavy = false): Move =>
  ({ name, clip, windup: t[0], impact: t[1], chain: t[2], recover: t[3], total: t[4], damage: h[0], poise: h[1], force: h[2], stop: h[3], push: h[4], across, zone, heavy });

export const MOVES = {
  jab: M('jab', 'jab', [0.03, 0.12, 0.24, 0.3, 0.42], [12, 20, 0.35, 0.055, 0.18]),
  cross: M('cross', 'cross', [0.035, 0.15, 0.27, 0.35, 0.5], [15, 24, 0.45, 0.065, 0.24]),
  hook: M('hook', 'hook_left', [0.06, 0.17, 0.3, 0.38, 0.55], [16, 26, 0.55, 0.075, 0.26], 0.9),
  body: M('body', 'body', [0.06, 0.17, 0.3, 0.38, 0.55], [15, 30, 0.5, 0.07, 0.22], 0.4, 'body'),
  uppercut: M('uppercut', 'uppercut', [0.11, 0.23, 0.52, 0.5, 0.76], [22, 45, 0.9, 0.12, 0.8], 0, 'head', true),
  overhand: M('overhand', 'overhand', [0.11, 0.24, 0.52, 0.5, 0.78], [22, 45, 0.9, 0.12, 0.9], -0.5, 'head', true),
  haymaker: M('haymaker', 'haymaker', [0.17, 0.3, 0.66, 0.62, 0.92], [28, 50, 1, 0.14, 1.0], -0.5, 'head', true),
} satisfies Record<MeleeMove, Move>;

const V = (m: Move, clip: BrawlClip, o: Partial<Move> = {}): Move => ({ ...m, clip, ...o });
export const VARIANTS: readonly Move[] = [
  V(MOVES.cross, 'jab_right'),
  V(MOVES.hook, 'hook_right', { across: -0.9 }),
  V(MOVES.body, 'body_right', { across: -0.4 }),
  V(MOVES.overhand, 'hook_heavy', { name: 'hook', across: 0.9 }),
];
const [QUICK, RIGHT, RIBS, BIG_HOOK] = VARIANTS;

export const CHAINS: readonly (readonly Move[])[] = [
  [MOVES.jab, MOVES.hook, MOVES.uppercut],
  [MOVES.jab, MOVES.cross, MOVES.overhand],
  [RIGHT, MOVES.body, MOVES.uppercut],
  [MOVES.jab, RIBS, BIG_HOOK],
  [MOVES.cross, MOVES.jab, MOVES.overhand],
  [MOVES.jab, QUICK, BIG_HOOK],
];

const S = (m: Move, clip: BrawlClip, take: string, style: Style, o: Partial<Move> = {}): Move => ({ ...m, clip, take, style, ...o });
const SLOW: [number, number, number, number, number] = [0.1, 0.22, 0.5, 0.48, 0.74];
const end = (name: MeleeMove, clip: BrawlClip, take: string, style: Style, across = 0, zone: 'head' | 'body' = 'head', t = SLOW): Move =>
  ({ ...M(name, clip, t, [MOVES.uppercut.damage, MOVES.uppercut.poise, 0.9, 0.12, 0.9], across, zone, true), take, style });

export const EXTRA = {
  stepJab: S(MOVES.jab, 'jab', 'me_step_jab', 'drive', { push: 0.3 }),
  stepCross: S(MOVES.cross, 'cross', 'me_step_cross', 'drive', { push: 0.4 }),
  powerCross: end('cross', 'cross', 'me_power_cross', 'drive'),
  swingLeft: S(MOVES.hook, 'hook_left', 'me_swing_left', 'swing'),
  swingRight: S(RIGHT, 'hook_right', 'me_swing_right', 'swing'),
  bigLeft: S(BIG_HOOK, 'hook_heavy', 'me_big_left', 'swing'),
  bigRight: end('hook', 'hook_right', 'me_big_right', 'swing', -0.9),
  digLeft: S(MOVES.body, 'body', 'me_dig_left', 'dig'),
  digRight: S(RIBS, 'body_right', 'me_dig_right', 'dig'),
  shovel: end('body', 'body_right', 'me_shovel', 'dig', -0.3, 'body'),
  riseLeft: S(MOVES.hook, 'uppercut', 'me_rise_left', 'rise', { name: 'uppercut', across: 0 }),
  riseRight: S(MOVES.hook, 'uppercut', 'me_rise_right', 'rise', { name: 'uppercut', across: 0 }),
  liftLeft: end('uppercut', 'uppercut', 'me_lift_left', 'rise'),
  liftRight: S(MOVES.uppercut, 'uppercut', 'me_lift_right', 'rise'),
  overLeft: end('overhand', 'overhand', 'me_over_left', 'swing', 0.5),
  rush: S(MOVES.cross, 'cross', 'me_rush', 'rush', { windup: 0.05, impact: 0.16, push: 0.55, force: 0.6, stop: 0.08 }),
  leap: S(MOVES.haymaker, 'haymaker', 'me_leap', 'leap', { windup: 0.08, impact: 0.22, chain: 0.5, recover: 0.5, total: 0.74, push: 1.3, across: -0.3 }),
} satisfies Record<string, Move>;

export const STEERED: Record<'in' | 'left' | 'right' | 'back', readonly (readonly Move[])[]> = {
  in: [[EXTRA.stepJab, EXTRA.stepCross, EXTRA.powerCross], [EXTRA.stepCross, EXTRA.stepJab, MOVES.overhand], [EXTRA.stepJab, EXTRA.stepCross, EXTRA.overLeft]],
  left: [[EXTRA.swingRight, EXTRA.swingLeft, EXTRA.bigRight], [EXTRA.digRight, EXTRA.swingLeft, EXTRA.bigRight], [EXTRA.swingRight, EXTRA.digLeft, MOVES.overhand]],
  right: [[EXTRA.swingLeft, EXTRA.swingRight, EXTRA.bigLeft], [EXTRA.digLeft, EXTRA.swingRight, EXTRA.bigLeft], [EXTRA.swingLeft, EXTRA.digRight, EXTRA.overLeft]],
  back: [[EXTRA.digLeft, EXTRA.riseRight, EXTRA.liftLeft], [EXTRA.digRight, EXTRA.riseLeft, EXTRA.liftRight], [EXTRA.riseLeft, EXTRA.digRight, EXTRA.shovel]],
};

export const MORE: readonly (readonly Move[])[] = [
  [MOVES.jab, EXTRA.digRight, EXTRA.liftLeft],
  [EXTRA.digLeft, MOVES.cross, EXTRA.overLeft],
  [MOVES.cross, EXTRA.riseLeft, EXTRA.bigRight],
  [EXTRA.riseRight, MOVES.hook, EXTRA.powerCross],
  [MOVES.hook, EXTRA.digRight, EXTRA.shovel],
  [RIGHT, EXTRA.stepJab, EXTRA.bigRight],
];

export function paced(m: Move, k: BrawlTiming | undefined): Move {
  if (!k || m.take || !(k.impact > 0) || k.impact >= k.seconds) return m;
  const impact = clamp(k.impact / clamp((k.impact / m.impact) * 0.5 + 0.5, 0.9, 1.15), m.impact * 0.85, m.impact * 1.12), rate = k.impact / impact;
  const after = (t: number | undefined, was: number) => impact + (t !== undefined && t > k.impact ? clamp((t - k.impact) / rate, (was - m.impact) * 0.75, was - m.impact) : was - m.impact);
  return { ...m, impact, windup: Math.min(k.windup / rate, impact - 0.02), chain: after(k.chain, m.chain), recover: after(k.recover, m.recover), total: impact + clamp((k.seconds - k.impact) / rate, m.total - m.impact, (m.total - m.impact) * 1.15) };
}

export const FOE_MOVES: readonly Move[] = [
  M('cross', 'enemy_jab', [0.32, 0.44, 0.8, 0.85, 1.0], [1, 25, 0.45, 0.06, 0.25]),
  M('hook', 'enemy_hook', [0.4, 0.53, 0.95, 1.0, 1.15], [1.4, 40, 0.65, 0.08, 0.4], -0.9),
  M('hook', 'enemy_hook_left', [0.4, 0.53, 0.95, 1.0, 1.15], [1.3, 35, 0.6, 0.08, 0.35], 0.9),
  M('body', 'enemy_body', [0.37, 0.5, 0.9, 0.95, 1.05], [1.1, 30, 0.5, 0.07, 0.3], 0.4, 'body'),
  M('uppercut', 'enemy_uppercut', [0.42, 0.55, 1.05, 1.1, 1.25], [1.6, 50, 0.8, 0.1, 0.5], 0, 'head', true),
];

export interface Tier {
  health: number; damage: number; gap: [number, number]; lead: number;
  soak: number; answer: number;
  vary: number; delay: number; follow: number;
  window: number;
  floor: number; wear: number;
  graze: number;
}
export const TIERS: Record<MeleeDifficulty, Tier> = {
  easy: { health: 60, damage: 4, gap: [1.9, 3.0], lead: 1.2, soak: 3, answer: 0.35, vary: 0.08, delay: 0, follow: 0, window: 0.5, floor: 0.6, wear: 18, graze: 0.4 },
  normal: { health: 100, damage: 7, gap: [0.9, 1.7], lead: 1.1, soak: 1.8, answer: 0.75, vary: 0.08, delay: 0.2, follow: 0.15, window: 0.43, floor: 0.52, wear: 26, graze: 0.5 },
  hard: { health: 160, damage: 9, gap: [0.6, 1.3], lead: 0.95, soak: 1.6, answer: 0.8, vary: 0.2, delay: 0.35, follow: 0.25, window: 0.34, floor: 0.47, wear: 32, graze: 0.75 },
};
export const STREET: Tier = { ...TIERS.easy, health: 85, damage: 5, gap: [1.4, 2.4], soak: 1.8, answer: 0.7, vary: 0.12, delay: 0.1, lead: 1.15, floor: 0.55, window: 0.45, wear: 20 };

export function warning(base: number, t: Tier, first: boolean, quick: boolean, r1: number, r2: number) {
  let s = base * (first ? Math.max(1.1, t.lead) : t.lead) * (1 + (r1 * 2 - 1) * t.vary);
  if (!first && quick) s *= 0.92;
  else if (!first && r2 < t.delay) s += 0.22 + r1 * 0.2;
  return Math.max(t.floor, s);
}

export function judge(early: number, window: number): 'clean' | 'good' | null {
  return early < 0 || early > window ? null : early <= Math.min(0.2, window * 0.7) ? 'clean' : 'good';
}

export function graze(early: number, lead: number, t: Tier) {
  return early > t.window && lead - early > 0.12 && early < t.window + 0.35 ? t.graze : 1;
}

export const GUARD_BACK = 25, GUARD_KEEP = 8;

export function guardCost(stamina: number, t: Tier, m: Move, damage: number, held: number) {
  const cost = t.wear * m.damage * (m.heavy ? 1.3 : 1);
  if (cost > stamina + 4) return { cost: stamina, chip: damage * 0.6, broke: true, riposte: false };
  const fresh = held < 1.1;
  return { cost: Math.min(stamina, cost * (fresh ? 0.75 : 1.1)), chip: m.heavy ? damage * 0.25 : m.zone === 'body' ? damage * 0.15 : 0, broke: false, riposte: fresh };
}

export interface Grit { health: number; maxHealth: number; poise: number; maxPoise: number; sinceHit: number; taken: number }
export const grit = (health: number, poise: number): Grit => ({ health, maxHealth: health, poise, maxPoise: poise, sinceHit: 9, taken: 0 });

export function recover(g: Grit, dt: number) {
  g.sinceHit += dt;
  if (g.sinceHit > 1.2) g.poise = Math.min(g.maxPoise, g.poise + g.maxPoise * 0.45 * dt);
}

export function absorb(g: Grit, m: Move, o: { finisher?: boolean; counter?: boolean; blocked?: boolean; scale?: number } = {}): { outcome: MeleeOutcome; damage: number } {
  const k = (o.scale ?? 1) * (o.counter ? 1.6 : 1);
  g.sinceHit = 0;
  if (o.blocked) {
    g.poise -= m.poise * 0.4 * k;
    const d = Math.min(g.health, m.damage * 0.15 * k);
    g.health -= d;
    if (g.health > 0) { g.poise = Math.max(g.poise, 5); return { outcome: 'blocked', damage: d }; }
    return { outcome: 'ko', damage: d };
  }
  let d = Math.min(g.health, m.damage * k);
  if (m.heavy && g.health - d <= g.maxHealth * 0.04 && g.health - d < 6) d = g.health;
  g.health -= d; g.poise -= m.poise * k; g.taken++;
  if (g.health <= 0.01) { g.health = 0; return { outcome: 'ko', damage: d }; }
  if (o.finisher || g.poise <= 0) { g.poise = g.maxPoise; g.taken = 0; return { outcome: 'knockdown', damage: d }; }
  return { outcome: 'stagger', damage: d };
}

export type Way = 'forward' | 'left' | 'back' | 'right';
export function wayOf(yaw: number, dx: number, dz: number): Way {
  const q = Math.round(wrap(yawOf(dx, dz) - yaw) / (Math.PI / 2));
  return q === 0 ? 'forward' : q === 1 ? 'left' : q === -1 ? 'right' : 'back';
}
export function reaction(way: Way, zone: 'head' | 'body', hard: boolean): BrawlClip {
  if (zone === 'body' && way !== 'forward') return 'hit_body';
  if (hard) return way === 'back' ? 'stagger' : `stagger_${way}`;
  return `hit_${way}`;
}

export const guardHit = (way: Way): BrawlClip => (way === 'left' || way === 'right' ? `block_hit_${way}` : 'block_hit');

export const REACH = 2.8;
export interface Mark { key: object; x: number; y: number; z: number; hostile?: boolean; wary?: boolean }

export function pick<T extends Mark>(from: { x: number; y: number; z: number }, aim: number, list: readonly T[], held: object | null, aimed: boolean, seen: (t: T) => boolean = () => true): T | null {
  let best: T | null = null, score = Infinity;
  for (const t of list) {
    if (Math.abs(t.y - from.y) > 1.5) continue;
    const dx = t.x - from.x, dz = t.z - from.z, d = Math.hypot(dx, dz), same = t.key === held;
    if (d > (t.hostile ? REACH + 0.6 : REACH)) continue;
    const off = d < 0.3 ? 0 : Math.abs(wrap(yawOf(dx, dz) - aim));
    const cone = t.hostile ? (aimed ? 1.9 : 3.2) : same ? 2.2 : d < 1.5 ? 1.9 : 1.3;
    if (off > cone) continue;
    const s = d + off * 1.5 - (same ? 1.2 : 0) - (t.hostile ? 2.5 : 0);
    if (s < score && seen(t)) { score = s; best = t; }
  }
  return best;
}

export const stepIn = (gap: number) => clamp((gap - 0.25) / 9, 0, 0.2);

export const DODGE = 0.46, DODGE_CHAIN = 0.28;

export function glide(dist: number, dur: number, t0: number, t1: number) {
  const f = (t: number) => { const u = clamp(t / dur, 0, 1); return 1 - (1 - u) * (1 - u); };
  return dist * (f(t1) - f(t0));
}

export class Buffer<T> {
  private item: T | null = null;
  private left = 0;
  put(v: T, keep = 0.4) { this.item = v; this.left = keep; }
  tick(dt: number) { if (this.item !== null && (this.left -= dt) <= 0) this.item = null; }
  get peek() { return this.item; }
  take() { const v = this.item; this.item = null; return v; }
  clear() { this.item = null; }
}

export class Turns<T extends object> {
  owner: T | null = null;
  private rest = 0;
  private waited = new Map<T, number>();
  tick(dt: number) { if (!this.owner) this.rest -= dt; for (const [k, w] of this.waited) this.waited.set(k, w + dt); }
  ask(who: T, ready: (o: T) => boolean) {
    if (!this.waited.has(who)) this.waited.set(who, 0);
    if (this.owner === who) return true;
    if (this.owner || this.rest > 0) return false;
    const mine = this.waited.get(who)!;
    for (const [o, w] of this.waited) if (o !== who && w > mine && ready(o)) return false;
    this.owner = who;
    return true;
  }
  done(who: T, rest: number) { if (this.owner === who) { this.owner = null; this.rest = rest; this.waited.set(who, 0); } }
  seize(who: T) { if (this.owner && this.owner !== who) return false; this.owner = who; if (!this.waited.has(who)) this.waited.set(who, 0); return true; }
  forget(who: T) { if (this.owner === who) { this.owner = null; this.rest = 0.5; } this.waited.delete(who); }
}
