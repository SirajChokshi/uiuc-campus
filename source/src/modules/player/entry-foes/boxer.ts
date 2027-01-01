import { peacefulStarts } from '../peaceful-start/start.ts';
import type { BrawlClip, BrawlTiming } from '../../characters/api.ts';
import type { FighterState, MeleeOutcome } from '../melee/api.ts';
import { FOE_MOVES, TIERS, paced, type Grit, type Move, type Tier } from '../melee/rules.ts';

type Went = 'hit' | 'evaded' | 'blocked' | 'soaked' | 'miss';
interface Blow { finisher: boolean; counter: boolean }
type Result = { outcome: MeleeOutcome; damage: number };

interface Craft {
  string: number; most: number;
  press: number;
  beat: number;
  patience: number;
  offGuard: number;
}

const CRAFT: Record<'normal' | 'hard', Craft> = {
  normal: { string: 0.4, most: 2, press: 0.4, beat: 0.52, patience: 2, offGuard: 1 },
  hard: { string: 0.7, most: 3, press: 0.6, beat: 0.48, patience: 2, offGuard: 0.85 },
};

const JAB = 0, HOOK = 1, LEFT = 2, BODY = 3, UPPER = 4;
const STRINGS: readonly (readonly number[])[] = [[JAB, HOOK], [JAB, BODY], [BODY, HOOK], [LEFT, HOOK], [JAB, LEFT, HOOK], [JAB, HOOK, BODY], [BODY, LEFT, UPPER]];
const BREAKERS: readonly (readonly number[])[] = [[BODY, UPPER], [JAB, BODY, HOOK], [BODY, LEFT, UPPER]];

interface Fighter { readonly g: Grit; readonly state: FighterState; went: Went; exposed: number }

export class Boxer {
  private c: Craft;
  private plan: readonly number[] = [];
  private i = 0;
  private attacks = 0;
  private shelled = 0;
  private breaking = false;
  private on = false;
  private offGuard = false;

  static of(t: Tier, body: { officer?: unknown }) {
    if (body.officer || !peacefulStarts()) return null;
    return t === TIERS.hard ? new Boxer(CRAFT.hard) : t === TIERS.normal ? new Boxer(CRAFT.normal) : null;
  }
  private constructor(c: Craft) { this.c = c; }

  choose(usual: Move, second: boolean, rng: () => number, timing: (c: BrawlClip) => BrawlTiming | undefined): Move {
    const m = this.next(second, rng);
    if (!m) return usual;
    const p = paced(m, timing(m.clip));
    return p === m ? m : { ...p, impact: Math.max(p.impact, 0.42), windup: Math.max(p.windup, 0.28) };
  }

  next(second: boolean, rng: () => number): Move | null {
    this.on = false;
    if (second) return this.i < this.plan.length - 1 ? FOE_MOVES[this.plan[++this.i]] : null;
    this.i = 0; this.plan = [];
    this.breaking = this.shelled >= this.c.patience;
    if (this.attacks++ === 0 || (!this.breaking && rng() >= this.c.string)) return null;
    const list = (this.breaking ? BREAKERS : STRINGS).filter((s) => s.length <= this.c.most);
    this.plan = list[Math.min(list.length - 1, Math.floor(rng() * list.length))];
    return FOE_MOVES[this.plan[0]];
  }

  beat(lead: number) { return Math.max(this.c.beat, lead); }

  presses(d: number) { return this.i < this.plan.length - 1 && d < 2.4; }

  after(f: Fighter, d: number, r: number) {
    const w = f.went, shelled = w === 'blocked' || w === 'soaked';
    this.on = this.presses(d) && (shelled || (w === 'hit' && r < this.c.press));
    this.offGuard = shelled;
    if (this.on) { f.exposed = 0; return true; }
    this.plan = []; this.i = 0;
    this.shelled = shelled && !this.breaking ? this.shelled + 1 : 0;
    return false;
  }

  hit<O extends Blow>(f: Fighter, m: Move, o: O, take: (m: Move, o: O) => Result): Result {
    if (this.on && f.state === 'strike') {
      const d = Math.min(f.g.health - 1, m.damage * 0.3);
      if (d > 0) { f.g.health -= d; return { outcome: 'blocked', damage: d }; }
    }
    return this.offGuard && (o.counter || f.exposed > 0) ? take({ ...m, damage: m.damage * this.c.offGuard }, o) : take(m, o);
  }
}
