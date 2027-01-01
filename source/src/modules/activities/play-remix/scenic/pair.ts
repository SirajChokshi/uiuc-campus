import type { Row } from '../../packs/roadtrips/ui.ts';
import { ramp, Tempers } from '../../play-patience/patience.ts';
import type { Hint, Reaction, Rider, Stop, Surprise, SurpriseDef, Tag, Tour } from './api.ts';
import { VOICES } from './cast.ts';
import { Nerves } from './nerves.ts';
import { fairness } from './plan.ts';

export const SIDES = ['#3fd1a8', '#c792ff'];

class Pair implements Surprise {
  readonly kind = 'pair' as const;
  readonly variant: string;
  over = false;
  wins = [0, 0];
  private fair = 0;
  private skipped = 0;
  private t: Tour;
  private fork: [Stop, Stop] | null = null;
  private bold = -1;
  private ask = 5;
  private owed = -1;
  readonly hurt = new Tempers<number>((i) => ({ fuse: this.who(i).guest.thrill ? 0.95 : 1.05, settle: 20, recover: 0.25 }));
  private made = false;
  private back: Nerves;
  private lean: number;

  constructor(t: Tour, variant: string) {
    this.t = t; this.variant = variant; this.lean = t.dice() < 0.5 ? 0 : 1;
    this.back = new Nerves(t.riders[1].guest, t.riders[1].mood, t.dice);
    if (variant === 'forks') for (const s of t.stops) s.fan = -1;
    t.say(VOICES[this.who(1).guest.name].joins, this.who(1).guest.name);
  }
  private who(i: number): Rider { return this.t.riders[i]; }
  private v(i: number) { return VOICES[this.who(i).guest.name]; }
  private name(i: number) { return this.who(i).guest.name; }

  tick(dt: number) {
    if (this.fork && this.fork.some((s) => s.shut)) this.fork = null;
    if (this.due?.shut) { this.due = null; this.owed = -1; this.ask = 1; }
    if (this.fork || this.due || this.ask < 0 || (this.ask -= dt) > 0) return;
    if (this.t.pending || this.t.crowded) { this.ask = 1; return; }
    this.ask = -1;
    this.propose();
  }

  private propose() {
    const t = this.t;
    if (t.left <= 1 && t.unvisited.some((s) => s.held)) { this.owed = -1; return; }
    const cost = (s: Stop) => t.way(s.stop.at) - (t.must?.(s) ? 2000 : t.wants?.(s) ? 150 : 0);
    const mine = (i: number) => t.unvisited.filter((s) => !s.held && (this.variant === 'forks' ? !t.claimed(s) : s.fan === i)).sort((a, b) => cost(a) - cost(b));
    const behind = this.wins[0] === this.wins[1] ? this.lean : this.wins[0] < this.wins[1] ? 0 : 1;
    if (this.owed >= 0) {
      const s = mine(this.owed)[0];
      if (s && t.way(s.stop.at) < (t.big ? 1100 : 700)) {
        this.due = s;
        t.announce(`${this.name(this.owed)}’s turn`, `Make it up to them at ${s.name}`, SIDES[this.owed]);
        t.say(t.fill(this.v(this.owed).demand, s.name), this.name(this.owed));
        if (!t.crowded) t.aim(s);
        return;
      }
      this.owed = -1;
    }
    this.bold = t.dice() < 0.5 ? behind : 1 - behind;
    const near = mine(1 - this.bold)[0];
    if (!near) return;
    const others = mine(this.bold).filter((s) => s !== near);
    const d0 = t.way(near.stop.at), reach = t.big ? 800 : 450;
    const far = others.find((s) => t.way(s.stop.at) > d0 + 100 && t.way(s.stop.at) < d0 + 350) ?? others.find((s) => t.way(s.stop.at) < Math.max(reach, d0 + 350));
    if (!far) return;
    this.fork = this.bold === 0 ? [far, near] : [near, far];
    const first = this.wins[0] > this.wins[1] ? 1 : this.wins[1] > this.wins[0] ? 0 : this.lean;
    for (const i of [first, 1 - first]) t.say(t.fill(this.v(i).demand, this.fork[i].name), this.name(i));
    t.trip.ui.shout('', `${this.name(0)} wants ${this.fork[0].name} · ${this.name(1)} wants ${this.fork[1].name}`, '#fff', 3.5);
    const owing = this.wins[0] !== this.wins[1] && t.way(this.fork[behind].stop.at) < d0 + 350;
    const pick = this.fork[owing ? behind : 1 - this.bold], other = this.fork[owing ? 1 - behind : this.bold];
    if (!t.crowded) t.aim(t.must?.(other) && !t.must(pick) ? other : pick);
    t.refresh();
  }

  private due: Stop | null = null;
  private side(s: Stop) {
    if (this.due === s) return this.owed;
    return this.variant === 'forks' ? (this.fork ? this.fork.indexOf(s) : -1) : s.fan;
  }

  tag(s: Stop): Tag | undefined {
    const i = this.side(s);
    if (i < 0) return undefined;
    if (s === this.due) return { right: `${this.name(i)}’s turn`, color: SIDES[i], offer: true, pull: 2500, label: `${s.name} · ${this.name(i)}’s turn` };
    const inFork = !!this.fork?.includes(s), short = this.wins[i] < this.wins[1 - i];
    return { right: inFork && i === this.bold ? `${this.name(i)} +$` : this.name(i), color: SIDES[i], offer: inFork, pull: (inFork ? 250 : 150) + (short ? 450 : 0), label: `${s.name} · ${this.name(i)}’s pick` };
  }

  visited(s: Stop): Reaction | void {
    if (this.variant === 'forks' && this.side(s) < 0 && !s.held && (this.t.crowded || this.t.claimed(s) || !this.fork)) this.skipped++;
    const i = this.side(s), bold = i >= 0 && i === this.bold && !!this.fork?.includes(s), due = this.due, owed = this.owed;
    const asked = !!this.fork?.includes(s);
    this.fork = null; this.due = null; this.owed = -1;
    this.ask = this.t.left > 0 ? 1.5 : -1;
    if (due && owed >= 0) {
      if (s === due) {
        this.wins[i]++; this.hurt.of(i).clear(); this.made = true;
        this.t.score('Made peace', 1, 0.4); this.t.cheer(0.15, i);
        return { note: `Peace made with ${this.name(i)} · ${this.wins[0]}–${this.wins[1]}`, color: SIDES[i], who: this.name(i), line: this.t.fill(this.v(i).pleased, s.name) };
      }
      if (i === 1 - owed) { this.made = true; this.t.score('Made peace', 0, 0.4); this.t.cheer(-0.06, owed); }
    }
    if (i < 0) return;
    const o = 1 - i;
    this.wins[i]++;
    const now = this.t.clock;
    this.hurt.of(i).soothe(40, now);
    const sting = (asked ? 32 : 24) * (this.t.wants?.(s) ? 0.8 : 1) + Math.max(0, this.wins[i] - this.wins[o] - 1) * 6;
    const f = this.hurt.of(o).note(sting, now, 1, 90);
    if (f.mood !== 'easy' && !this.made && this.t.left > 0) this.owed = o;
    this.t.cheer(0.1, i); this.t.cheer(-ramp(f.strain, 10, 80, 0.03, 0.06), o);
    if (bold) this.t.reward(2);
    const sore = f.mood !== 'easy';
    const note = `${this.name(i)}’s pick${bold ? ' · bonus tip' : ''} · ${this.wins[0]}–${this.wins[1]}`;
    if (sore || this.t.dice() < 0.35) return { note, color: SIDES[i], who: this.name(o), line: this.t.fill(sore ? this.v(o).sulk : this.v(o).snubbed, s.name) };
    return { note, color: SIDES[i], who: this.name(i), line: this.t.fill(this.v(i).pleased, s.name) };
  }

  stunt(size: number) {
    const a = this.who(0), b = this.who(1);
    const f = this.back.stunt(b.guest.thrill ? 'fast' : 'drift', size, this.t.clock);
    if (a.guest.thrill !== b.guest.thrill && (f.mood !== 'easy' || this.t.dice() < 0.5)) this.t.say(f.line, b.guest.name);
  }

  hint(): Hint | undefined {
    const t = this.t;
    if (t.crowded) return undefined;
    const owed = this.wins[0] === this.wins[1] ? -1 : this.wins[0] < this.wins[1] ? 0 : 1;
    let s = this.due ?? (this.fork && owed >= 0 ? this.fork[owed as 0 | 1] : null);
    if (s && !this.due && !t.must?.(s)) s = this.fork!.find((q) => t.must?.(q)) ?? s;
    return s && !s.seen && !s.shut ? { to: s.stop.at, stop: s } : undefined;
  }
  rows(): Row[] { return [{ text: `${this.name(0)} vs ${this.name(1)}`, right: `${this.wins[0]}–${this.wins[1]}` }]; }

  end(won: boolean) {
    this.over = true;
    if (!won) return;
    const [a, b] = this.wins, n = this.t.done.length - this.skipped - (this.t.stops.some((s) => s.held && s.seen) ? 1 : 0);
    if (n <= 0) return;
    this.fair = n === 1 ? (a + b ? 1 : 0.5) : fairness(a, b, n);
    this.t.score('Kept both happy', this.fair, n < 2 ? 0.75 : 1.5);
    if (Math.abs(a - b) >= 2) this.t.reward(3);
  }
  farewell(): [string, string] | undefined {
    const [a, b] = this.wins;
    if (Math.abs(a - b) < 2) return a && b && this.fair >= 1 ? [this.name(1), 'Fair and square. I’d share a back seat with them again.'] : undefined;
    const w = a > b ? 0 : 1;
    return this.t.dice() < 0.5 ? [this.name(w), this.v(w).gloat] : [this.name(1 - w), this.v(1 - w).grumble];
  }
}

export const pair: SurpriseDef = { kind: 'pair', variants: ['turns', 'forks'], opening: true, open: (t, v) => (t.riders.length > 1 ? new Pair(t, v) : null) };
