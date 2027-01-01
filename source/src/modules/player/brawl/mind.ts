import type { Move } from '../melee/rules.ts';
import { Attack } from './attack.ts';
import type { Blow, Coming, Profile, Puppet, Result, Went, Who } from './api.ts';
import { Counter } from './counter.ts';
import { Defend } from './defend.ts';
import { profileFor } from './profile.ts';
import { Read } from './read.ts';
import { Tactics } from './tactics.ts';

export class Mind {
  readonly profile: Profile;
  readonly read = new Read();
  readonly defend: Defend; readonly counter: Counter; readonly attack: Attack; readonly tactics: Tactics;
  private f: Puppet;
  static of(f: Puppet, w: Who, adjust?: (w: Who, p: Profile | null) => Profile | null) { const p = adjust ? adjust(w, profileFor(w)) : profileFor(w); return p ? new Mind(f, p) : null; }
  private constructor(f: Puppet, p: Profile) {
    this.f = f; this.profile = p;
    this.defend = new Defend(p, this.read); this.counter = new Counter(p, this.read);
    this.attack = new Attack(p, this.read); this.tactics = new Tactics(p, this.read);
  }
  tick(dt: number) { this.read.tick(dt, this.f); this.defend.tick(this.f, dt); this.counter.tick(this.f, dt); this.tactics.tick(this.f, dt); }
  sees(c: Coming) { this.read.swung(c, this.f); if (this.f.fights) this.defend.sees(this.f, c); }
  hit(m: Move, o: Blow, take: (m: Move, o: Blow, how?: 'block' | 'take') => Result) {
    const r = this.defend.hit(this.f, m, o, take);
    if (r.outcome === 'blocked' && this.f.state === 'circle' && !this.f.answering) this.answer('block');
    return r;
  }
  answer(why: 'block' | 'slip' | 'miss') {
    if (!this.f.fights || this.f.answering || this.f.exposed > 0) return;
    const s = this.counter.after(this.f, why);
    if (s >= 0) this.f.reply(s);
  }
  threw(m: Move, went: Went) { this.read.threw(m, went); return this.attack.after(this.f, went); }
}
