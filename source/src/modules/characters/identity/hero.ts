import { makeRng } from '../../../core/load.ts';
import type { Appearance } from '../api.ts';
import type { Wardrobe } from '../authored.ts';
import { outfitOf, type Person } from '../looks.ts';
import type { Form, Identities } from './identities.ts';

export const PLAYER = 'player';

export interface Guise { who: Person; form: Form;   apart: boolean; version: number }

export class Hero {
  private stage: { wardrobe: Wardrobe };
  private people: Identities;
  private owner: Person | null = null;
  private asked: Appearance = { outfit: 'player' };
  private form: Form | null = null;
  version = 0;
  constructor(stage: { wardrobe: Wardrobe }, people: Identities) { this.stage = stage; this.people = people; }

  static wants(a: Appearance) { return a.identity === PLAYER || a.outfit === 'player'; }
  private static styled(a: Appearance) { return a.identity !== PLAYER && !!(a.model || a.shirt || a.pants || a.skin); }

  enter(a: Appearance, seed: number): Guise {
    const who: Person = { seed: a.seed ?? seed, hero: true, base: 'player' };
    if (!this.owner) { this.owner = who; this.dress(a.identity === PLAYER ? { outfit: 'player' } : a, who); return this.guise(who); }
    if (Hero.styled(a)) return { who: { ...who, mirror: true }, form: this.make(a, who), apart: true, version: 0 };
    return this.guise({ ...this.owner, mirror: true });
  }
  change(g: Guise, a: Appearance): Guise {
    if (g.who === this.owner) { if (a.identity !== PLAYER) this.dress(a, g.who); return this.guise(g.who); }
    if (Hero.styled(a) || (g.apart && a.identity !== PLAYER)) return { who: g.who, form: this.make(a, g.who), apart: true, version: 0 };
    return this.guise(g.who);
  }
  stale(g: Guise | undefined): g is Guise { return !!g && !g.apart && g.version !== this.version; }
  slip(): Appearance { return { ...this.asked, identity: PLAYER }; }

  private guise(who: Person): Guise { return { who, form: this.form!, apart: false, version: this.version }; }
  private dress(a: Appearance, who: Person) {
    const { identity: _, ...asked } = a;
    this.asked = { ...asked, seed: who.seed };
    this.stage.wardrobe.hero = { ...asked, seed: undefined };
    this.form = this.make(this.asked, who);
    this.version++;
  }
  forsake(g: Guise) {
    if (g.form.model?.summons?.state !== 'lost') return;
    if (g.apart) { g.form = this.make({ outfit: g.form.look.outfit, model: g.form.model.id }, g.who); return; }
    if (this.form?.model?.summons?.state === 'lost') { this.form = this.make(this.asked, this.owner!); this.version++; }
    g.form = this.form!; g.version = this.version;
  }
  private make(a: Appearance, who: Person) {
    const w = this.stage.wardrobe, b = { ...a, seed: who.seed }, outfit = outfitOf(b, makeRng(who.seed, 'person')());
    return this.people.form(b, who, outfit !== 'player' && !w.named(b) ? null : w.choose(b, outfit, makeRng(who.seed, 'model')()));
  }
}
