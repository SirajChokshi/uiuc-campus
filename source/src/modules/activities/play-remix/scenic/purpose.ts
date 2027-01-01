import type { Row } from '../../packs/roadtrips/ui.ts';
import { clockText, type Flavor, type Reaction, type Stop, type Surprise, type Tag, type Tour } from './api.ts';
import { FLAVOR_NAME, type Purpose } from './cast.ts';

export const PICK = '#3fd1a8', STAR = '#ffd166';
const WEIGHT = 1.5;

export const titleOf = (p: Purpose, star?: Stop) => p.title.replace('{TO}', star?.name ?? 'last');

export class Errand implements Surprise {
  readonly kind = 'purpose' as const;
  readonly variant: string;
  over = false;
  readonly p: Purpose;
  readonly quota: number;
  readonly star: Stop | null;
  got = 0;
  time = 0;
  private t: Tour;
  private kinds = new Set<Flavor>();
  private result = -1;
  private served: Stop | null = null;

  constructor(t: Tour, p: Purpose, quota: number, star: Stop | null, time: number) {
    this.t = t; this.p = p; this.variant = p.shape; this.quota = quota; this.star = star; this.time = time;
    if (star) star.held = true;
  }

  get text() {
    const n = this.t.left + this.t.done.length;
    if (this.result >= 0) return `Snap ${n} sights`;
    switch (this.p.shape) {
      case 'picks': return `Snap ${n} sights, ${this.quota} of them ${this.t.riders[0].guest.name}’s picks`;
      case 'spread': return `Snap ${n} sights of ${this.quota} different kinds`;
      case 'rush': return `Snap ${n} sights before the ${this.p.goal.toLowerCase()}`;
      case 'finale': return `Snap ${n} sights, ending at ${this.star?.name}`;
      default: { const never: never = this.p.shape; return never; }
    }
  }

  tick(dt: number) {
    if (this.p.shape !== 'rush' || this.result >= 0) return;
    const was = this.time;
    this.time -= dt;
    if (this.time < 10 && Math.ceil(this.time) !== Math.ceil(was) && this.time > 0) this.t.trip.sound('timer_tick', 0.5);
    if (this.time <= 0 && !this.t.at) {
      this.settle(Math.max(0, 0.5 - this.t.left * 0.2));
      this.t.announce('Running late', `The ${this.p.goal.toLowerCase()} has started. Finish the drive anyway`, '#ff6b6b');
      if (this.p.late) this.t.say(this.p.late);
    }
  }

  private settle(v: number) { if (this.result < 0) { this.result = v; this.t.score(this.p.goal, v, WEIGHT); } }

  private serves(s: Stop) {
    if (this.p.shape === 'picks') return s.fan === 0 && this.got < this.quota;
    if (this.p.shape === 'spread') return !this.kinds.has(s.flavor) && this.got < this.quota;
    return false;
  }

  wanted(s: Stop) { return s === this.served || this.serves(s); }

  needs(s: Stop) {
    if (!this.serves(s) || this.result >= 0) return false;
    const rest = this.t.unvisited.filter((q) => q !== s && this.serves(q));
    return (this.p.shape === 'picks' ? rest.length : new Set(rest.map((q) => q.flavor)).size) < this.quota - this.got;
  }

  must(s: Stop) {
    if (this.result >= 0) return false;
    if (s === this.star) return this.t.left === 1;
    return this.serves(s) && this.quota - this.got >= this.t.left;
  }

  tag(s: Stop): Tag | undefined {
    if (s === this.star) return this.t.left === 1 ? { right: 'Finale', color: STAR, pull: 5000, offer: true, label: `${s.name} · finale` } : { right: 'Save for last', color: STAR, pull: -1500, label: `${s.name} · save for last` };
    if (!this.serves(s)) return undefined;
    const tight = this.quota - this.got >= this.t.left;
    return { right: this.p.shape === 'picks' ? 'Pick' : FLAVOR_NAME[s.flavor], color: PICK, pull: tight ? 3000 : 300 };
  }

  visited(s: Stop): Reaction | void {
    const t = this.t;
    switch (this.p.shape) {
      case 'picks': case 'spread': {
        const hit = this.serves(s);
        this.served = hit ? s : null;
        this.kinds.add(s.flavor);
        if (!hit) { if (t.left === 0) this.settle((this.got / this.quota) ** 1.5); return; }
        this.got++;
        t.cheer(0.04, 0);
        if (this.got >= this.quota || t.left === 0) this.settle((this.got / this.quota) ** 1.5);
        return { note: `${this.p.goal} · ${this.got} of ${this.quota}`, color: PICK, line: t.fill(this.p.hit, s.name) };
      }
      case 'rush':
        if (t.left === 0 && this.result < 0) { this.settle(1); t.reward(2); return { note: `Made it with ${clockText(this.time)} to spare`, color: '#6fdc9a' }; }
        return;
      case 'finale':
        if (s === this.star) {
          if (t.left === 0) { this.settle(1); t.cheer(0.08, 0); t.reward(2); return { note: this.p.goal, color: STAR, line: t.fill(this.p.hit, s.name) }; }
          this.settle(t.left === 1 ? 0.4 : 0.1);
          return { note: 'Too early for the finale', color: '#ff6b6b', line: this.p.early };
        }
        if (t.left === 0) this.settle(0);
        return;
      default: { const never: never = this.p.shape; return never; }
    }
  }

  note() { return this.star && this.must(this.star) ? `Finish at ${this.star.name}` : ''; }

  rows(): Row[] {
    const state = this.result >= 1 ? 'done' : this.result >= 0 ? 'bad' : '';
    switch (this.p.shape) {
      case 'picks': case 'spread': return [{ text: this.p.goal, right: `${this.got}/${this.quota}`, state }];
      case 'rush': return [{ text: `${this.p.goal} in`, right: this.result >= 0 && this.time <= 0 ? 'Late' : clockText(this.time), state: state || (this.time < 20 ? 'bad' : '') }];
      case 'finale': return this.result >= 0 ? [{ text: this.p.goal, right: 'Missed', state: 'bad' }] : [];
      default: { const never: never = this.p.shape; return never; }
    }
  }

  end(won: boolean) { this.over = true; if (won) this.settle(this.quota ? (this.got / this.quota) ** 1.5 : 0); }
  farewell(): [string, string] { return [this.t.riders[0].guest.name, this.result >= 0.99 ? this.p.won : this.p.lost]; }
  get met() { return this.result >= 0.99; }
}
