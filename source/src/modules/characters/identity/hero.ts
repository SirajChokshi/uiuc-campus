import { makeRng } from '../../../core/load.ts';
import type { Appearance } from '../api.ts';
import type { Wardrobe } from '../authored.ts';
import { outfitOf, type Person } from '../looks.ts';
import type { Form, Identities } from './identities.ts';
import { decideGender, roleGender, type Gender } from '../gender/index.ts';
import { allowing, allowUnstated, askedGender, shownBy, takesUnstated, unasked, wantedGender, wears } from './gender.ts';

export const PLAYER = 'player';

export interface Guise { who: Person; form: Form; gender: Gender;   apart: boolean; version: number }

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

  genderOf(a: Appearance, was = this.asked.gender, worn = this.form?.model?.id ?? this.asked.model): Gender {
    const w = this.stage.wardrobe, named = w.named(a);
    const chosen = named ? shownBy(named) : a.model ? this.people.saved.genderOfModel(a.model, w) : null;
    const copied = !!chosen && a.model !== worn && !!was && a.gender === was && !roleGender(a.role);
    const want = copied ? null : wantedGender(a);
    if (want || chosen) return decideGender({ gender: want, model: chosen });
    if (was) return was;
    const outfit = outfitOf(a, makeRng(a.seed ?? 0, 'person')()), bare = unasked(a);
    const model = (outfit === 'player' ? w.choose(bare, outfit, makeRng(a.seed ?? 0, 'model')()) : null) ?? w.models.find((m) => m.role === 'player');
    return decideGender({ model: (model && shownBy(model)) ?? 'male' });
  }
  private other(a: Appearance) {
    const g = askedGender(a);
    return !!g && g !== this.asked.gender;
  }
  private apart(a: Appearance, who: Person): Guise {
    const gender = this.genderOf(a, who.gender ?? this.asked.gender), own = { ...who, gender };
    if (takesUnstated(who) || takesUnstated(this.owner) || !wantedGender(a)) allowUnstated(own);
    return { who: own, form: this.make(a, own), gender, apart: true, version: 0 };
  }

  enter(a: Appearance, seed: number): Guise {
    const who: Person = { seed: a.seed ?? seed, hero: true, base: 'player' };
    if (!this.owner) {
      this.owner = who;
      this.dress(a.identity === PLAYER ? { outfit: 'player', gender: a.gender, role: a.role, ...(a.model && { model: a.model }) } : a, who);
      return this.guise(who);
    }
    if (Hero.styled(a) || this.other(a)) return this.apart(a, { ...who, mirror: true });
    return this.guise({ ...this.owner, mirror: true });
  }
  change(g: Guise, a: Appearance): Guise {
    if (g.who === this.owner) { if (a.identity !== PLAYER) this.dress(a, g.who); return this.guise(g.who); }
    if (Hero.styled(a) || this.other(a) || (g.apart && a.identity !== PLAYER)) return this.apart(a, { ...g.who, gender: g.gender });
    return this.guise({ ...g.who, gender: this.asked.gender });
  }
  stale(g: Guise | undefined): g is Guise { return !!g && !g.apart && g.version !== this.version; }
  slip(): Appearance { return { ...this.asked, gender: this.asked.gender ?? this.genderOf(this.asked), identity: PLAYER }; }
  slipOf(g: Guise): Appearance {
    const out = this.slip();
    if (!g.apart) return out;
    out.gender = g.gender;
    if (!wears(this.stage.wardrobe.named(out), g.gender, true)) delete out.model;
    return out;
  }
  resolve(a: Appearance): Appearance {
    const out = this.slip(), gender = this.genderOf(a);
    if (this.owner && gender === out.gender) return out;
    Object.assign(out, { gender }, a.model && { model: a.model }, a.role && { role: a.role });
    if (!wears(this.stage.wardrobe.named(out), gender, true)) delete out.model;
    return out;
  }

  private guise(who: Person): Guise { return { who, form: this.form!, gender: this.asked.gender!, apart: false, version: this.version }; }
  private dress(a: Appearance, who: Person) {
    const { identity: _, ...asked } = a;
    const gender = this.genderOf(asked), named = this.stage.wardrobe.named(asked);
    this.asked = { ...asked, seed: who.seed, gender };
    if (!wears(named, gender, true)) delete this.asked.model;
    who.gender = gender;
    if (!wantedGender(asked) || (named && !shownBy(named))) allowUnstated(who);
    this.stage.wardrobe.hero = { ...this.asked, seed: undefined };
    if (takesUnstated(who)) allowUnstated(this.stage.wardrobe.hero);
    this.form = this.make(this.asked, who);
    this.version++;
  }
  forsake(g: Guise) {
    if (g.form.model?.summons?.state !== 'lost') return;
    if (g.apart) { g.form = this.make({ outfit: g.form.look.outfit, model: g.form.model.id }, { ...g.who, gender: g.gender }); return; }
    if (this.form?.model?.summons?.state === 'lost') { this.form = this.make(this.asked, this.owner!); this.version++; }
    g.form = this.form!; g.gender = this.asked.gender!; g.version = this.version;
  }
  private make(a: Appearance, who: Person) {
    const w = this.stage.wardrobe, b: Appearance = { ...a, seed: who.seed, gender: who.gender }, outfit = outfitOf(b, makeRng(who.seed, 'person')());
    const named = w.named(b);
    if (named && !shownBy(named)) allowUnstated(who);
    if (takesUnstated(who)) allowUnstated(b);
    const m = allowing(takesUnstated(who), () => (outfit !== 'player' && !w.namedFor(b) ? null : w.choose(b, outfit, makeRng(who.seed, 'model')())));
    return this.people.form(b, who, m);
  }
}
