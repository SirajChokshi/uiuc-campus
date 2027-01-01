import { ordinary, Spar, type Sparrer } from '../bugwalk/spar.ts';
import type { Puppet } from '../brawl/api.ts';
import { Mind } from '../brawl/mind.ts';
import { STYLE_NAMES } from '../brawl/profile.ts';
import { Boxer } from '../entry-foes/boxer.ts';
import type { EngageOptions, MeleeBody, MeleeDifficulty, MeleeStyle } from '../melee/api.ts';
import { STREET, TIERS, type Grit, type Tier } from '../melee/rules.ts';

type Fighter = Puppet & Sparrer & {
  readonly body: MeleeBody; readonly scripted: boolean; readonly timid: boolean; readonly g: Grit;
  mind: Mind | null; tier: Tier; damage: number; spare: number;
}
export interface Way { spar: Spar | null; boxer: Boxer | null }

const given = (v: number | undefined) => v !== undefined && Number.isFinite(v);
const level = (d: MeleeDifficulty | undefined) => (d && Object.hasOwn(TIERS, d) ? d : undefined);
const style = (s: MeleeStyle | undefined) => (s && STYLE_NAMES.includes(s) ? s : undefined);

export class Terms {
  private difficulty: MeleeDifficulty | undefined;
  private style: MeleeStyle | undefined;
  private boxer = false;
  private health = false; private damage = false; private spare = false;

  constructor(o: EngageOptions, scripted: boolean) { this.note(o); if (!scripted) this.difficulty = undefined; }
  private note(o: EngageOptions) {
    this.difficulty = level(o.difficulty) ?? this.difficulty;
    this.style = style(o.style) ?? this.style;
    if (o.boxer !== undefined) this.boxer = !!o.boxer;
    if (given(o.health)) this.health = true;
    if (given(o.damage)) this.damage = true; else if (o.difficulty) this.damage = false;
    if (given(o.spare)) this.spare = true;
  }

  change(f: Fighter, o: EngageOptions): Way | null {
    const was = f.mind?.profile;
    const d = level(o.difficulty), s = style(o.style);
    const boxer = o.boxer === undefined ? this.boxer : !!o.boxer;
    const harder = !!d && d !== (was ? was.level : this.difficulty ?? 'normal');
    const moves = !f.timid && !f.body.officer && (boxer !== this.boxer || (!!was && (harder || (!!s && s !== was.style))));
    this.note(o);
    if (!moves) return null;
    this.style ??= was?.style as MeleeStyle | undefined;
    const scripted = f.scripted || !!this.difficulty;
    const mind = Mind.of(f, { body: f.body, scripted, timid: false, rng: f.rng, opts: { difficulty: this.difficulty, style: this.style, boxer } });
    if (mind) this.style = mind.profile.style as MeleeStyle;
    if (mind && was) Object.assign(mind.read, f.mind!.read);
    const tier = mind?.profile.tier ?? ordinary(scripted ? TIERS[this.difficulty ?? 'normal'] : STREET, f, f.body);
    f.mind = mind; f.tier = tier;
    if (!this.health) { const share = f.g.health / f.g.maxHealth; f.g.maxHealth = tier.health; f.g.health = share * tier.health; }
    if (!this.damage) f.damage = tier.damage;
    if (!this.spare) f.spare = mind?.profile.level === 'hard' ? 0 : 20;
    return { spar: mind ? null : Spar.of(f), boxer: boxer ? Boxer.of(tier, f.body) : null };
  }
}
