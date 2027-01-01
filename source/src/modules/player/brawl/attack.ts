import { BLOWS, repertoire, strikeOf, type Kind, type Repertoire, type Strike } from '../entry-attack/blows.ts';
import { clamp, type Move } from '../melee/rules.ts';
import type { Profile, Puppet, Went } from './api.ts';
import type { Read } from './read.ts';

export const FAIR = 0.42;
const GAP = 0.22;
const REEL = 0.44, BREATH = 0.4;
const LANDED = 2;

const pick = <T>(list: readonly T[], r: number) => list[Math.min(list.length - 1, Math.floor(r * list.length))];

export class Attack {
  private p: Profile; private read: Read;
  private plan: Kind[] = [];
  private i = 0;
  private now: Strike = BLOWS.straight;
  private f: Puppet | null = null;
  private attacks = 0;
  private last: Kind | null = null;
  private lastLine = '';
  private press = false; private chase = false;
  private landed = 0;
  private room = 0;
  private held = false;
  private flinch = 0;
  private shelled = 0;
  private guarded = false;
  private spareGuard = 0; private spareBig = 0;
  private lead0 = 0.5;

  constructor(p: Profile, read: Read) { this.p = p; this.read = read; read.habits.adopt(p.style); }
  private get kit(): Repertoire { return repertoire(this.p.style); }

  choose(f: Puppet, was: Move, counter: boolean, next: boolean): Move {
    this.f = f;
    const K = this.kit, r = f.rng;
    if (next) {
      if (this.i >= this.plan.length - 1) return was;
      this.i++;
      if (this.guarded && this.i === this.plan.length - 1 && this.spareGuard <= 0 && this.turtling(f) >= 0.5 && r() < 0.6) this.plan[this.i] = 'breaker';
    } else {
      this.plan = this.opening(f, counter);
      this.i = 0; this.landed = 0; this.room = 0; this.guarded = false;
      this.attacks++; this.spareGuard--; this.spareBig--;
    }
    const kind = this.plan[this.i], b = (this.now = BLOWS[kind]);
    if (kind === 'breaker') { this.spareGuard = 2; this.shelled = 0; }
    if (kind === 'haymaker') this.spareBig = 3;
    this.last = kind;
    this.press = r() < K.press + this.turtling(f) * 0.5;
    this.chase = r() < K.chase + this.read.mash * 0.3 || (this.read.habits.debut && !this.read.habits.answered);

    const H = this.read.habits, ease = H.debut && (this.i > 0 || kind === 'haymaker') ? 0.7 : 1;
    if (ease < 1) return { ...b, damage: b.damage * ease * (this.landed > 0 ? 0.75 : 1) };
    return this.landed > 0 ? { ...b, damage: b.damage * 0.75 } : b;
  }

  private turtling(f: Puppet) {
    return clamp(Math.max(this.read.turtle, this.shelled * 0.4, this.shelled > 0 && f.sight.raised > 0.8 ? 0.7 : 0), 0, 1);
  }

  private opening(f: Puppet, counter: boolean): Kind[] {
    const K = this.kit, r = f.rng, most = Math.max(1, Math.floor(this.p.most));
    const turtle = this.turtling(f), breaks = this.spareGuard <= 0 && turtle >= 0.5 && r() < 0.6 + turtle * 0.4;
    const H = this.read.habits;
    H.signature = H.debut = false;
    const strung = most > 1 && this.p.string > 0 && r() < (this.p.string + H.bias('string')) * K.string + (this.shelled > 0 ? 0.4 : 0);
    if (counter) {
      if (breaks && f.sight.raised > 0.5) return ['breaker'];
      const head: Kind = r() < K.own ? K.answer : 'counter';
      const own = H.answer(f, 'counter', most, this.p.string > 0, this.spareBig <= 0);
      if (own) return own;
      return strung && !BLOWS[head].heavy ? [head, pick(K.follow, r())] : [head];
    }
    if (breaks) return strung && f.sight.raised <= 0.5 ? [K.single[0], 'breaker'] : ['breaker'];
    const own = H.plan(f, most, this.p.string > 0, this.spareBig <= 0);
    if (own) return own;
    if (this.attacks === 0) return [pick(K.single.slice(0, 3), r())];
    const ok = (k: Kind) => k !== 'haymaker' || this.spareBig <= 0;
    if (strung) {
      const lines = K.strings.filter((l) => l.length <= most && l.every(ok) && l.join() !== this.lastLine);
      const fit = lines.length ? lines : K.strings.filter((l) => l.length <= most);
      if (fit.length) {
        const line = pick(fit, r());
        this.lastLine = line.join();
        return [...line];
      }
    }
    const list = K.single.filter((k) => k !== this.last && ok(k));
    return [pick(list.length ? list : K.single, r())];
  }

  lead(f: Puppet, m: Move, lead: number, counter: boolean, next: boolean) {
    const b = strikeOf(m);
    if (!b) return Math.max(FAIR, lead);
    const T = this.p.tier, K = this.kit, r = f.rng;
    const first = this.attacks === 1 && !counter && !next;
    let floor = Math.max(FAIR, T.floor), s: number;
    if (b.kind === 'counter') {
      floor = Math.max(FAIR, T.floor - 0.05);
      s = floor + r() * 0.05;
    } else {
      const spread = Math.max(0.1, T.vary);
      s = b.pace * (first ? Math.max(1.15, T.lead) : T.lead) * K.pace * this.read.habits.warn * (1 + (r() * 2 - 1) * spread);
      if (next) s *= 0.95;
      if (b.kind === 'haymaker') floor = Math.max(floor, 0.72);
      else if (b.kind === 'breaker') floor = Math.max(floor, 0.55);
      s = Math.max(floor, s);
    }
    if (next) s = Math.max(s, this.room);
    const early = clamp(Math.max(this.read.early, this.flinch), 0, 1);
    const odds = Math.min(0.6, (this.p.trick + this.read.habits.bias('trick')) * 1.5 * K.hold + early * 0.35) * (b.kind === 'counter' ? 0.5 : 1);
    const H = this.read.habits, bait = H.signature && H.is('thief');
    const hold = this.p.trick > 0 && !first && !this.held && b.kind !== 'haymaker' && b.kind !== 'breaker' && (r() < odds || bait);
    this.held = hold;
    if (hold) s = Math.max(s + 0.2, T.window + 0.4 + r() * 0.14);
    return (this.lead0 = Math.max(FAIR, s));
  }

  private get more() { return this.i < this.plan.length - 1 && !!this.f && this.f.fights && this.f.dist < 2.4; }

  after(f: Puppet, went: Went): boolean {
    this.f = f;
    const b = this.now, T = this.p.tier, since = f.sight.sinceDodge;
    if (went === 'evaded' || (went === 'hit' && since < this.lead0 + 0.05)) {
      const hasty = this.lead0 - since < 0.36 && (went === 'hit' || since > T.window * 0.6);
      this.flinch = this.flinch * 0.7 + (hasty ? 0.3 : 0);
    }
    const open = this.p.opening * b.risk * (this.held ? 1.1 : 1) * this.read.habits.open;
    let on = false;
    switch (went) {
      case 'evaded':
        f.exposed = Math.max(open, Math.min(this.p.opening, 0.8));
        break;
      case 'blocked':
        this.guarded = true;
        on = this.press && this.more;
        f.exposed = on ? 0 : Math.max(open * 0.8, Math.min(this.p.opening * 0.8, 0.7));
        this.room = 0;
        break;
      case 'soaked':
        this.guarded = true;
        on = this.more;
        this.room = 0;
        break;
      case 'hit': {
        this.landed++;
        const reeling = b.heavy || b.kind === 'breaker' || f.sight.stamina < 5;
        on = this.more && this.chase && !reeling && this.landed < LANDED;
        this.room = REEL + BREATH - GAP;
        break;
      }
      case 'miss':
        f.exposed = 0.7 * b.risk;
        break;
      default: { const never: never = went; void never; }
    }
    if (on) return true;
    this.read.habits.done(f);
    if (f.exposed > 0 && b.risk > 1) f.len = Math.max(f.len, f.t + Math.min(f.exposed * 0.8, 0.5 + 0.4 * b.risk));
    if (b.kind !== 'breaker') this.shelled = this.guarded ? this.shelled + 1 : 0;
    this.plan = []; this.i = 0;
    return false;
  }
  answered() { this.shelled = Math.min(this.shelled, 1); }
  get presses() { return this.press && this.more; }
}
