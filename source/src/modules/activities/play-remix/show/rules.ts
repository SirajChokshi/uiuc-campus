import { variantAllowed } from '../../peaceful-missions/jobs/variants.ts';
import type { Skill, Trick } from '../../packs/garage/score.ts';
import { ACTS, BRIEFS, type ActKind, type Brief, type Rule } from './briefs.ts';

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const LEN = 100;
export const target = (n: number) => 1600 + 300 * clamp(n, 0, 4);
export const GOLD = 2.2, SILVER = 1.5;

export function stake(held: number, rule: Rule) {
  const steps = rule === 'hype' ? [1, 1.5, 2, 2.5, 3] : [1, 1.3, 1.6, 2, 2.5];
  return steps[Math.min(held, steps.length - 1)];
}
export const spill = (rule: Rule) => (rule === 'clean' ? 1 : 0.6);

export const SKILL_NAME: Record<Skill, string> = { drift: 'drifts', nearMiss: 'near misses', oncoming: 'oncoming runs', air: 'air' };

export function worth(b: Brief, total: number, tricks: readonly Trick[]) {
  const base = tricks.reduce((t, q) => t + q.points, 0) || 1;
  const loved = tricks.reduce((t, q) => t + (q.skill === b.loves ? q.points : 0), 0) / base;
  let k = 1 + 0.4 * loved;
  if (b.rule === 'variety' && new Set(tricks.map((q) => q.skill)).size > 1) k *= 2;
  if (b.rule === 'clean') k *= 1.1;
  return Math.round(total * k);
}

export class Book {
  banked = 0;
  pot = 0;
  held = 0;
  best = 0;
  spills = 0;
  banks = 0;
  b: Brief;
  goal: number;
  constructor(b: Brief, goal: number) { this.b = b; this.goal = goal; }
  get next() { return stake(this.held, this.b.rule); }
  get all() { return this.banked + this.pot; }
  add(total: number, tricks: readonly Trick[]) {
    const v = Math.round(worth(this.b, total, tricks) * this.next);
    this.pot += v; this.held++;
    return v;
  }
  get cash() { return Math.round(this.pot * (this.b.rule === 'thrift' ? 1.2 : 1)); }
  bank() {
    const v = this.cash;
    if (v <= 0) return 0;
    this.banked += v; this.best = Math.max(this.best, v); this.banks++;
    this.pot = 0; this.held = 0;
    return v;
  }
  crash(share = 1) {
    if (this.pot <= 0) return 0;
    const lost = Math.round(this.pot * spill(this.b.rule) * share);
    this.pot -= lost; this.held = share < 0.5 ? Math.floor(this.held / 2) : 0; this.spills++;
    return lost;
  }
  award(v: number) { const k = Math.round(v); this.banked += k; return k; }
  get passed() { return this.banked >= this.goal; }
  get golden() { return this.banked >= this.goal * GOLD; }
}

export const PURSE: Record<ActKind, number> = { salute: 0.3, pass: 0.4, drift: 0.4, slalom: 0.55, duel: 0.65, tail: 0.6, race: 0.75 };
export const duelNeed = (goal: number) => Math.round((goal * 0.15) / 10) * 10;
export const isRival = (k: ActKind) => k === 'duel' || k === 'race' || k === 'tail';
export function purse(b: Brief, goal: number, k: ActKind, far = false) {
  const m = (b.rule === 'requests' && !isRival(k) ? 1.5 : 1) * (far ? 1.2 : 1);
  return Math.round((goal * PURSE[k] * m) / 10) * 10;
}
export const extraTime = (b: Brief) => (b.rule === 'encore' ? 14 : 8);
export const MAX_EXTRA = 45;

export function grade(points: number, goal: number) {
  const r = points / goal;
  if (r < 1) return clamp(r * 0.4);
  if (r < SILVER) return 0.3 + ((r - 1) / (SILVER - 1)) * 0.2;
  if (r < GOLD) return 0.5 + ((r - SILVER) / (GOLD - SILVER)) * 0.3;
  return 0.8 + clamp((r - GOLD) / 0.5) * 0.2;
}

export function briefFor(turn: number, forced?: string) {
  const open = BRIEFS.filter((b) => variantAllowed('garage-showoff', 'brief', b.id));
  return open.find((b) => b.id === forced) ?? open[((Math.floor(turn) % open.length) + open.length) % open.length];
}

export function pairFor(b: Brief, round: number, used: readonly ActKind[], rng: () => number, forced?: ActKind): [ActKind, ActKind] {
  const easy: ActKind[] = ['salute', 'pass', 'drift', 'slalom'], bold: ActKind[] = ['duel', 'race', 'tail', 'drift', 'slalom'];
  const draw = (from: ActKind[], not?: ActKind) => {
    const score = (k: ActKind) => (b.acts.includes(k) ? 2 : 0) - used.filter((u) => u === k).length * 3 - (used.at(-1) === k ? 3 : 0) + rng() * 1.5;
    return from.filter((k) => k !== not && variantAllowed('garage-showoff', 'act', k)).map((k) => ({ k, s: score(k) })).sort((x, y) => y.s - x.s)[0].k;
  };
  if (forced && round === 0 && variantAllowed('garage-showoff', 'act', forced)) return isRival(forced) ? [draw(easy), forced] : [forced, draw(bold, forced)];
  const second = draw(round % 2 === 0 ? bold.filter(isRival) : bold);
  return [draw(easy, second), second];
}

export interface Forced { brief?: string; act?: ActKind }
export function parseForced(q: string | null | undefined): Forced | null {
  if (!q) return null;
  const out: Forced = {};
  for (const part of q.split(/[:,]/)) {
    if (BRIEFS.some((b) => b.id === part) && variantAllowed('garage-showoff', 'brief', part)) out.brief = part;
    else if ((ACTS as readonly string[]).includes(part) && variantAllowed('garage-showoff', 'act', part)) out.act = part as ActKind;
  }
  return out.brief || out.act ? out : null;
}
