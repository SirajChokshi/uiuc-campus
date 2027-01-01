import { minded } from '../brawl/profile.ts';
import type { FighterState, MeleeBody, MeleeOutcome } from '../melee/api.ts';
import { STREET, TIERS, type Grit, type Move, type Tier } from '../melee/rules.ts';

interface Style extends Tier {
  opening: number;
  budget: number;
}

const COMMON = { answer: 1, vary: 0.06, delay: 0, follow: 0, window: 0.56, floor: 0.64, lead: 1.3, graze: 0.5 };
export const PASSER: Style = { ...STREET, ...COMMON, health: 108, damage: 4, gap: [0.7, 1.2], soak: 1.5, wear: 20, opening: 0.55, budget: 9 };
export const ROOKIE: Style = { ...TIERS.easy, ...COMMON, health: 80, damage: 3.5, gap: [0.9, 1.5], soak: 1.5, wear: 18, opening: 0.85, budget: 6 };

export interface Sparrer {
  readonly g: Grit;
  readonly state: FighterState;
  readonly tier: Tier;
  readonly damage: number;
  readonly move: Move;
  guarding: boolean;
  leeway: number; cover: number; exposed: number; braced: boolean; wait: number; len: number; went: string; taunt: boolean;
}
interface Blow { finisher: boolean; counter: boolean; bonus?: boolean }
type Result = { outcome: MeleeOutcome; damage: number };

export function ordinary(t: Tier, o: { timid?: boolean }, body: MeleeBody): Tier {
  if (o.timid || body.officer) return t;
  return t === STREET ? PASSER : t === TIERS.easy ? ROOKIE : t;
}
const style = (t: Tier): Style | null => (t === PASSER ? PASSER : t === ROOKIE ? ROOKIE : null);

export class Spar {
  private dealt = 0;
  private purse = 0;
  private was: FighterState = 'approach';
  lesser = false;

  static of(f: Sparrer) { return style(f.tier) ? new Spar(f) : null; }

  private constructor(f: Sparrer) {
    f.leeway = 1; f.taunt = false; f.wait *= 0.6;
  }

  hit<O extends Blow>(f: Sparrer, m: Move, o: O, take: (m: Move, o: O) => Result): Result {
    const S = style(f.tier);
    if (!S) return take(m, o);
    const g = f.g, earned = o.counter || f.exposed > 0, tired = this.dealt >= S.budget;
    if (!earned) {
      if (tired) f.leeway = Math.max(f.leeway, 1);
      return take({ ...m, damage: m.damage * (f.state === 'windup' && f.braced ? 0.4 : 1), poise: 0 }, o);
    }
    if (this.purse <= 0) this.purse = g.maxHealth * S.opening;
    const gain = o.counter ? 1.6 * (o.bonus ? 1.15 : 0.95) : 1.3;
    let d = m.heavy ? this.purse : Math.min(m.damage * gain * 1.1, this.purse);
    if (g.health - d < g.maxHealth * 0.22) d = g.health + 1;
    const r = take({ ...m, damage: d / gain, poise: 0, heavy: false }, { ...o, finisher: false });
    this.purse -= r.damage;
    if (this.purse < 6) { this.purse = 0; f.exposed = 0; f.leeway = 0; }
    return r;
  }

  get tired() { return this.spent; }
  private spent = false;
  open(f: Sparrer, seconds: number, share: number) {
    const S = style(f.tier);
    if (!S) return;
    f.exposed = seconds; this.purse = f.g.maxHealth * S.opening * share;
  }

  tick(f: Sparrer, willing: boolean, rng: () => number) {
    const s = f.state, was = this.was, S = style(f.tier);
    if (s === was) return;
    this.was = s;
    if (!S) return;
    const tired = this.dealt >= S.budget;
    if (s === 'windup') f.braced = !tired;
    else if (s === 'strike') {
      if (f.went === 'hit' && (this.dealt += f.damage * f.move.damage) >= S.budget) { f.leeway = 3; this.spent = true; }
      if (f.went === 'evaded' || f.went === 'blocked') { f.exposed = 1.4; this.purse = f.g.maxHealth * S.opening * (this.lesser ? 0.7 : 1); }
      else if (f.went === 'miss') this.purse = f.g.maxHealth * S.opening * 0.5;
      this.lesser = false;
    } else if (s === 'down') f.len = 1.25 + rng() * 0.3;
    else if (s === 'circle' && was === 'rising' && willing) {
      f.leeway = tired ? 3 : 0; f.cover = tired ? 0 : 1.2; f.guarding = !tired;
    }
  }
}

export const keepsDodge = (f: { tier: Tier }) => !!style(f.tier) || minded(f.tier);
