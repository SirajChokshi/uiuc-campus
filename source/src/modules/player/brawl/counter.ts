import { GUARD_BACK, clamp } from '../melee/rules.ts';
import type { Profile, Puppet } from './api.ts';
import type { Read } from './read.ts';

const REACT = 0.3;
const FAR = 2.5;

export class Counter {
  private p: Profile; private read: Read;
  private cool = 0; private judged = false; private tired = 0;
  private chasing = false; private wary = 0;
  constructor(p: Profile, read: Read) { this.p = p; this.read = read; }

  private get sure() { return this.p.counter > 0 ? clamp(0.65 + this.p.counter * 0.6, 0, 1) : 0; }
  private rolls(f: Puppet, chance: number) { return chance >= 1 || (chance > 0 && f.rng() < chance); }

  after(f: Puppet, why: 'block' | 'slip' | 'miss'): number {
    const r = this.read, c = this.p.counter > 0 ? Math.max(0.05, this.p.counter + r.habits.bias('counter')) : 0;
    r.whiff = false;
    if (c <= 0 || f.dist > FAR) return -1;
    const habit = clamp((r.mash - 0.15) / 0.3, 0, 1), usual = c * 0.9;
    let chance: number, wait: number;
    switch (why) {
      case 'block':
        chance = r.big ? Math.max(usual, this.sure * (0.85 + 0.3 * r.heavy)) : usual + (this.sure - usual) * habit;
        wait = 0.16 - 0.06 * habit;
        break;
      case 'slip': chance = this.sure; wait = 0.2; break;
      case 'miss': chance = r.big ? this.sure : c * 0.6 + (this.sure - c * 0.6) * habit; wait = r.big ? 0.08 : 0.15; break;
      default: { const never: never = why; void never; return -1; }
    }
    if (!this.rolls(f, chance)) return -1;
    return this.go(f, wait + f.rng() * 0.06);
  }

  tick(f: Puppet, dt: number) {
    this.cool -= dt; this.wary -= dt;
    const r = this.read, s = f.sight;
    if (this.chasing && !f.answering && f.state !== 'windup') {
      this.chasing = false;
      if (f.went === 'evaded') this.wary = 8;
    }
    if (s.stamina < GUARD_BACK - 5) this.tired += dt;
    else { this.tired = 0; if (s.stamina > GUARD_BACK + 15) this.judged = false; }
    if (r.whiff && r.since > 0.8) r.whiff = false;
    if (r.wasted && s.sinceDodge > 0.8) r.wasted = false;
    if (this.p.counter <= 0 || f.state !== 'circle' || f.answering || f.exposed > 0 || f.slipping || !f.fights || r.earned || f.dist > FAR || s.action === 'none') return;
    if (r.whiff) { const d = this.after(f, 'miss'); if (d >= 0) f.reply(d); return; }
    if (r.wasted) {
      r.wasted = false;
      if (this.cool <= 0 && this.wary <= 0 && this.rolls(f, this.p.counter * (0.75 + 0.2 * r.early))) { f.reply(this.go(f, 0)); this.chasing = true; }
      return;
    }
    if (this.tired > 0.25 && !this.judged && this.cool <= 0 && !f.closing && s.action !== 'hurt') {
      this.judged = true;
      if (this.rolls(f, this.chance(r.turtle))) f.reply(this.go(f, 0.1));
    }
  }

  private chance(habit: number) { const c = this.p.counter; return c + (this.sure - c) * clamp(0.4 + habit, 0, 1); }

  private go(f: Puppet, wait: number) {
    this.cool = 1.5;
    this.read.wasted = false;
    if (this.tired > 0) this.judged = true;
    const reeling = f.sight.action === 'hurt' ? 0.25 : 0;
    return Math.max(wait, reeling, this.read.locked - REACT + 0.05);
  }
}
