import { Grind } from '../entry-counter/grind.ts';
import { clinchOf } from '../entry-strain/moves.ts';
import { Habit, big } from '../entry-defend/habit.ts';
import { BEHIND, slipFar, slipWay, type Guarded } from '../entry-defend/slip.ts';
import { clamp, type Move } from '../melee/rules.ts';
import type { Blow, Coming, Profile, Puppet, Result } from './api.ts';
import type { Read } from './read.ts';

type Plan = 'take' | 'block' | 'slip' | 'break' | 'open' | 'blind';
type Take = (m: Move, o: Blow, how?: 'block' | 'take') => Result;

const WISE = 3.5, AHEAD = 0.22;

export class Defend {
  private p: Profile; private read: Read;
  private habit = new Habit(); private grind = new Grind();
  private taken = 0; private cool = 0;
  private left = 0; private cracked = false;
  guard = 1;
  private rested = 9;
  wise = 0;
  private ducks = false;
  private plan: Plan | null = null; private due = 0; private next: Move | null = null;
  constructor(p: Profile, read: Read) { this.p = p; this.read = read; }

  private get mash() { return clamp(Math.max(this.read.mash, this.habit.rush), 0, 1); }
  private get worth() { return Math.max(1, this.p.worth); }

  tick(f: Guarded, dt: number) {
    this.grind.tick(f, dt); this.habit.tick(dt); this.cool -= dt; this.wise -= dt; this.rested += dt;
    if (this.rested > 3 && f.state !== 'down' && f.state !== 'rising') this.guard = Math.min(1, this.guard + dt * 0.15);
    if (f.g.sinceHit > 1.6) this.taken = 0;
    if (f.exposed <= 0 && this.plan !== 'open') { this.left = 0; this.cracked = false; }
    if (this.plan) {
      this.due -= dt;
      if (this.next && this.due <= AHEAD) this.evade(f);
      if (this.due < -0.3) this.plan = this.next = null;
      else if (f.state === 'circle' && !f.answering && (this.plan === 'block' || this.plan === 'break' || this.next)) f.wait = Math.max(f.wait, 0.05);
    } else if (f.state === 'circle' && f.fights && f.exposed <= 0 && !f.slipping && this.mash > 0.45 && f.dist < 2.4 && this.guard > 0.3) {
      f.cover = Math.max(f.cover, 0.3); f.guarding = true;
    }
  }

  sees(f: Guarded, c: Coming) {
    this.habit.saw(c); this.grind.saw(c, c.counter || f.exposed > 0);
    this.plan = this.next = null; this.due = c.impact;
    const m = c.m, heavy = big(m);
    if (clinchOf(m)) return;
    if (c.counter || (f.exposed > 0 && !(heavy && this.cracked))) {
      if (this.left <= 0) this.left = this.worth;
      this.plan = 'open';
      return;
    }
    if ((f.off ?? 0) >= BEHIND) { this.plan = 'blind'; return; }
    if (f.state === 'windup' || f.state === 'strike') return;
    if (f.slipping) return;
    const reeling = f.state === 'stagger' || f.state === 'recover';
    if (heavy) {
      if (this.wise > 0) this.dodge(f, m);
      else if (this.ready(f)) { this.plan = 'break'; this.raise(f); }
      return;
    }
    const mash = this.mash, H = this.habit, must = this.taken >= this.p.patience;
    const surprise = (H.calm * 0.6 + H.fresh * 0.4) * (1 - mash);
    const [gb, gs] = this.read.habits.guard, slack = gb <= -1 && gs <= -1;
    const block = clamp(this.p.block * (1.05 - 0.35 * surprise + mash * 0.2) + gb, 0, 0.95);
    const slip = clamp(this.p.dodge * (1.2 - 0.45 * surprise + mash * 0.4) + gs, 0, gs >= 1 ? 1 : 0.85);
    if (f.answering) { this.plan = 'block'; this.raise(f); return; }
    if (f.state === 'recover' && f.rng() > mash * this.p.block * 0.3) { this.plan = 'take'; return; }
    if (slack && !reeling) { this.plan = 'take'; return; }
    if (this.cool <= 0 && f.rng() < slip && (!reeling || must || mash > 0.5)) { this.dodge(f, m); return; }
    if ((must || f.guarding || f.rng() < block) && this.ready(f)) { this.plan = 'block'; this.raise(f); }
    else this.plan = 'take';
  }

  private ready(f: Guarded) { return f.state === 'circle' || !!f.steady?.(); }

  private raise(f: Guarded) {
    f.cover = Math.max(f.cover, this.due + 0.45); f.guarding = true;
    if (f.posed) f.show({ clip: 'block', seconds: this.due + 0.2 });
  }

  private dodge(f: Guarded, m: Move) {
    this.plan = 'slip'; this.next = m;
    if (this.due <= AHEAD) this.evade(f);
    else if (f.state !== 'circle' && !this.ready(f)) this.plan = this.next = null;
  }

  private evade(f: Guarded) {
    const m = this.next!, way = slipWay(m); this.next = null;
    const duck = way !== 'back' && m.zone === 'head' && (this.ducks = !this.ducks);
    if (this.ready(f) && f.slip(way, slipFar(way, !!m.heavy), Math.max(0.1, this.due), duck)) {
      this.cool = big(m) ? 0.5 : 2 - this.mash * 0.8; this.taken = 0;
      return;
    }
    this.plan = f.state === 'circle' ? 'block' : null;
    if (this.plan) this.raise(f);
  }

  hit(f: Guarded, m: Move, o: Blow, take: Take): Result & { broke?: boolean } {
    const plan = this.plan; this.plan = this.next = null;
    const mm = { ...m, damage: m.damage * this.p.tough }, heavy = big(m);
    if (heavy && this.cracked && !o.counter) { f.exposed = 0; this.left = 0; this.cracked = false; }
    if (o.counter || f.exposed > 0 || plan === 'open') return this.cash(f, mm, o, take);
    if (!heavy) mm.damage *= this.grind.keep;
    if ((f.off ?? 0) >= BEHIND || (plan === 'blind' && f.state !== 'windup')) return take(mm, o, 'take');
    if (f.state === 'windup') {
      if (heavy && this.wise <= 0 && f.incoming > f.t) return this.crack(f, mm, o, take);
      if (heavy) f.braced = true;
      else if (this.read.habits.is('bruiser') && !this.read.habits.tired && f.crowd < 2 && this.read.habits.signature) f.braced = true;
      const r = take({ ...mm, poise: mm.poise * 0.8 }, heavy ? { ...o, finisher: false } : o);
      if (r.outcome === 'blocked') { this.guard = Math.max(0, this.guard - 0.1); this.rested = 0; }
      return r;
    }
    if (heavy && (plan === 'break' || (!plan && this.wise <= 0 && f.state !== 'strike'))) return this.crack(f, mm, o, take);
    const blocks = heavy ? f.state !== 'strike' : plan === 'block' || plan === 'slip' || f.answering || (!plan && this.taken >= this.p.patience && f.state === 'circle');
    if (!blocks) {
      this.taken++;
      return take({ ...mm, damage: mm.damage * 1.4, poise: mm.poise * 0.6 }, { ...o, finisher: false }, 'take');
    }
    const cost = (0.3 + 0.15 * m.force + (m.zone === 'body' ? 0.08 : 0)) * (1.4 - clamp(this.p.block, 0, 1) * 0.7);
    this.rested = 0;
    if (!heavy && this.guard < cost) return this.smash(f, mm, o, take, 1.2, 0, 0);
    this.guard = Math.max(0, this.guard - cost); this.taken = 0;
    const worn = 1 - this.guard;
    return take({ ...mm, poise: mm.poise * 0.7, damage: mm.damage * (1 + worn * 0.8) }, { ...o, finisher: false }, 'block');
  }

  private crack(f: Guarded, m: Move, o: Blow, take: Take) {
    const shell = this.read.habits.is('shell');
    const r = this.smash(f, m, o, take, 0.8, Math.max(1, this.worth - (shell ? 0 : 1)), 1.0);
    if (shell) this.wise = WISE * 0.7;
    return r;
  }

  private smash(f: Guarded, m: Move, o: Blow, take: Take, share: number, blows: number, seconds: number) {
    f.unsettle();
    if (big(m)) this.wise = WISE;
    const r = take({ ...m, damage: m.damage * share, poise: 0, heavy: true }, { ...o, finisher: false }, 'take');
    this.guard = 1; this.taken = 0;
    if (r.outcome !== 'stagger') return r;
    f.show({ clip: 'stagger', take: 'guard_break', seconds: 0.9, impact: 0.1 });
    if (blows <= 0) { this.taken = this.p.patience; return { ...r, broke: true }; }
    f.exposed = seconds; this.left = blows; this.cracked = true;
    return { ...r, broke: true };
  }

  private cash(f: Guarded, m: Move, o: Blow, take: Take): Result {
    if (f.state === 'windup') f.unsettle();
    f.braced = false;
    if (this.left <= 0) this.left = this.worth;
    f.exposed = Math.max(f.exposed, 0.3);
    const rest = this.left - 1;
    const last = big(m) || rest <= 0.01 || (!!m.heavy && rest <= 1.01);
    const pay = last && !big(m) ? 1 + clamp(rest, 0, 1) * 0.25 : 1;
    const floor = last && !this.cracked && (!!m.heavy || !!o.finisher);
    const r = take({ ...m, damage: m.damage * pay * (big(m) ? 1.15 : 1), poise: 0, heavy: last && m.heavy }, { ...o, finisher: floor }, 'take');
    this.left = rest;
    if (last || r.outcome !== 'stagger') {
      f.exposed = 0; this.left = 0; this.cracked = false; this.taken = this.p.patience;
    } else f.exposed = Math.max(f.exposed, 0.75);
    return r;
  }
}
