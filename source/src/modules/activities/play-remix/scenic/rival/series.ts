import type { Row } from '../../../packs/roadtrips/ui.ts';
import { clockText, type Hint, type Reaction, type Stop, type Tag, type Tour } from '../api.ts';
import { BAD, Contest, free, go, GOOD, open, roads } from './contest.ts';
import { DOT, ofDot } from './guides.ts';
import { wanted } from './race.ts';
import { Van } from './van.ts';

interface Leg { s: Stop; due: number; by: '' | 'you' | 'dot' }

const brisk = (m: number) => m / 10 + 8;

export class Series extends Contest {
  readonly variant = 'series';
  readonly what = 'Beat Dot’s best of three';
  readonly legs: Leg[];
  private i = 0;
  private plan: Stop | null = null;

  constructor(t: Tour, order: Stop[], due: number[]) {
    super(t, DOT, Van.start(t, order[0].stop.at));
    this.legs = order.map((s, i) => ({ s, due: due[i], by: '' }));
    this.van.go(order[0].stop.at, due[0]);
    this.plan = this.best();
    t.announce('Best of three!', `Dot starts at ${order[0].name} · pick your order`, DOT.color);
    this.shout(DOT.hello, order[0].name, !t.crowded);
    this.guest(this.voice.rival, (this.plan ?? order[0]).name);
    if (!t.crowded && this.plan) t.aim(this.plan);
  }

  get mine() { return this.legs.filter((l) => l.by === 'you').length; }
  get hers() { return this.legs.filter((l) => l.by === 'dot').length; }
  private get tally() { return `${this.mine}–${this.hers}`; }

  private best(): Stop | null {
    const t = this.t, left = this.legs.filter((l) => !l.by && open(l.s));
    let pick: Stop | null = null, top = -Infinity;
    for (const a of left) {
      const da = t.way(a.s.stop.at), ta = brisk(da), slack = a.due - this.age - ta;
      let k = Math.min(slack, 20) - ta * 0.1 + (wanted(t, a.s) ? 4 : 0);
      if (slack < 0) k -= 100;
      if (this.mine === 0) {
        const next = Math.max(-60, ...left.filter((b) => b !== a).map((b) => b.due - this.age - ta - brisk(t.way(b.s.stop.at, a.s.stop.at))));
        k += Math.min(next, 20) * 1.5 + (next < 0 ? -100 : 0);
      }
      if (k > top) { top = k; pick = a.s; }
    }
    return pick;
  }

  private advance() {
    while (this.i < this.legs.length && this.legs[this.i].by) this.i++;
    const l = this.legs[this.i];
    if (l && !this.over) this.van.go(l.s.stop.at, l.due - this.age);
    if (!this.plan || !open(this.plan) || this.legs.find((q) => q.s === this.plan)?.by) this.plan = this.best();
  }

  protected step(dt: number) {
    const l = this.legs[this.i];
    if (!l) { this.settle(this.unfinished()); return; }
    if (!open(l.s)) { l.by = 'dot'; this.advance(); return; }
    const time = l.due - this.age;
    if (time < 8 && time > 0 && Math.ceil(time) !== Math.ceil(time + dt)) this.t.trip.sound('timer_tick', 0.5);
    if (!this.due(time, l.s, dt)) return;
    l.by = 'dot';
    this.take(l.s);
    if (this.hers >= 2) {
      this.settle(this.mine ? 0.35 : 0, 5);
      this.t.cheer(-0.06);
      this.t.announce(`Dot wins ${this.hers}–${this.mine}`, ofDot(`{She} checked off ${l.s.name}`), BAD);
      this.shout(DOT.gloat, l.s.name, true);
      this.guest(this.voice.beaten);
      return;
    }
    this.t.announce(`Dot takes ${l.s.name}`, ofDot(`${this.tally} · next {she}’s due at ${this.legs.find((q) => !q.by)?.s.name ?? ''}`), BAD);
    this.shout(DOT.gloat, l.s.name);
    const before = this.plan;
    this.advance();
    if (this.plan && this.plan !== before && (this.t.heading === l.s || this.t.heading === before || !this.t.crowded)) this.t.aim(this.plan);
  }

  visited(s: Stop): Reaction | void {
    const l = this.legs.find((q) => q.s === s && !q.by);
    if (!l) {
      if (this.t.left - (this.t.unvisited.some((q) => q.held) ? 1 : 0) < 2 - this.mine) {
        this.settle(this.unfinished());
        return { note: 'Out of photos for Dot’s contest', color: BAD };
      }
      return;
    }
    l.by = 'you';
    if (this.mine >= 2) return this.win(s, this.hers ? `You beat Dot ${this.tally}!` : 'Clean sweep! 2–0 over Dot', this.hers ? 2 : 3);
    this.t.cheer(0.04); this.t.reward(0.5);
    this.advance();
    return { note: `${this.hers ? `Level with Dot ${this.tally}` : `You lead Dot ${this.tally}`} · one more wins`, color: GOOD, who: DOT.name, line: this.t.fill(this.one(DOT.sulk), s.name) };
  }

  tag(s: Stop): Tag | undefined {
    const i = this.legs.findIndex((q) => q.s === s && !q.by);
    if (i < 0) return undefined;
    return { right: `Dot ${clockText(this.legs[i].due - this.age)}`, color: DOT.color, icon: 'street_race', offer: true, pull: s === this.plan ? 1200 : 500, label: `${s.name} · Dot’s stop ${i + 1}` };
  }
  rows(): Row[] { return [{ text: 'You vs Dot', right: this.tally, state: this.hers ? 'bad' : this.mine ? 'done' : '' }]; }
  note() {
    const l = this.legs[this.i];
    return l ? `First to 2 · Dot reaches ${l.s.name} in ${clockText(l.due - this.age)}` : '';
  }
  protected unfinished() { return this.mine ? 0.5 : 0.2; }
  hint(): Hint | undefined { return this.plan ? go(this.plan) : undefined; }
}

type Measure = (to: Stop, from?: Stop) => number;

export function timetable(t: Tour, [a, b, c]: Stop[], w: Measure = (to, from) => t.way(to.stop.at, from?.stop.at)): number[] {
  const d1 = t.allow(w(a), 8);
  const direct = t.allow(w(b), 20), viaA = brisk(w(a)) + brisk(w(b, a)) + 6, viaC = (w(c) + w(b, c)) / 12 + 8;
  const d2 = Math.ceil(Math.max(d1 + 12, direct, Math.min(viaA, viaC)));
  const d3 = Math.ceil(Math.max(d2 + 15, t.allow(w(b) + w(c, b), 28), Math.min(t.allow(w(a) + w(c, a), 16), d2 + t.allow(w(c, b), 6))));
  return [d1, d2, d3];
}

export function openSeries(t: Tour): Series | null {
  if (t.left - (t.unvisited.some((s) => s.held) ? 1 : 0) < 2) return null;
  const k = t.big ? 1 : 0.6, w: Measure = roads(t);
  const pool = free(t).sort((p, q) => t.way(p.stop.at) - t.way(q.stop.at)).slice(0, 6).filter((s) => w(s) > 120 * k).sort((p, q) => w(p) - w(q)).slice(0, 4);
  while (pool.length < 3) { const m = t.more(200 * k, 900 * k); if (!m) return null; pool.push(m); }
  let best: Stop[] = [], top = -Infinity;
  for (const a of pool) for (const b of pool) for (const c of pool) {
    if (a === b || b === c || a === c) continue;
    const order = [a, b, c], [d1, d2, d3] = timetable(t, order, w);
    const viaC = (w(c) + w(b, c)) / 12 + 8, viaA = brisk(w(a)) + brisk(w(b, a));
    const score = (viaC >= d2 ? 40 : 0) + (viaA < d2 ? 15 : 0) - d3 * 0.6 - Math.abs(w(a) - 450 * k) * 0.05 + (wanted(t, a) ? 10 : 0) + (d1 > 25 ? 10 : 0) + t.dice() * 25;
    if (score > top) { top = score; best = order; }
  }
  return new Series(t, best, timetable(t, best, w));
}
