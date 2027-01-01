import { clamp, scaled, type Form, type Track } from './track.ts';
import { chaseRate } from '../../play-speed/chase.ts';

export interface Duel {
  push: number;
  ease: number;
  pack: number;
  chase?: number;
}

const MARGIN = 1.4;
const COMMIT = 7;
const MOST_OWED = 1.6;
const SLACK = 0.8, RECOVER = 0.04;

const smooth = (x: number) => { const k = clamp(x, 0, 1); return k * k * (3 - 2 * k); };

export function rangeOf(d: Duel, par: number, i: number, n: number) {
  return { best: par * (1 - d.push), most: par * (1 + d.ease + (n > 1 ? (d.pack * i) / (n - 1) : 0)) };
}

export function verdict(theirs: number, usual: number, best: number, most: number) {
  const d = usual - theirs, reach = Math.max(2, (d > 0 ? usual - best : most - usual) * 1.3);
  return clamp(theirs + MARGIN * Math.tanh(d / reach), best, most);
}

export function aim(u: number, leads: boolean, end: number, seed: number) {
  const press = Math.exp(-(((u - 0.3 - seed * 0.2) / 0.08) ** 2));
  const o = (leads ? 0.5 : -0.4) * (1 - 0.75 * press);
  return o + (end - o) * smooth((u - 0.55) / 0.2);
}

interface Contender<T> {
  who: T;
  usual: number; best: number; most: number;
  from: number;
  rate: number;
  fixed: number;
  out: boolean;
}

export class Pacemaker<T> {
  readonly lap: number;
  foe: T | null = null;
  form: number;
  trend: number;
  private list: Contender<T>[];
  private out: number[] = [];
  private index = 0;
  private last = 0;
  private seen = 0;
  private since = 0;
  private turn = 0;
  private leads = true;
  private done = false;
  private engaged = 1;
  private seed: number;
  owed = 0;
  earning = false;
  chase = 0;
  private extra = 0;

  constructor(lap: number, rivals: { who: T; from: number; usual: number; best: number; most: number }[], seed = 0) {
    this.lap = lap; this.seed = seed % 1;
    this.list = rivals.map((r) => ({ ...r, rate: (lap - r.from) / r.usual, fixed: 0, out: false }));
    this.form = this.trend = lap / (rivals[0]?.usual ?? lap);
    this.foe = rivals[0]?.who ?? null;
  }

  drop(who: T) { for (const c of this.list) if (c.who === who) c.out = true; }

  private even(c: Contender<T>, now: number, time: number) { return c.from + ((this.lap - c.from) * now) / time; }
  private steady(c: Contender<T>, time: number) { return (this.lap - c.from) / time; }

  heading(now: number, me: number) {
    const w = 0.85 * smooth((me / this.lap - 0.15) / 0.7), all = now > 1 ? clamp(me / now, 0.3, 2) : this.trend;
    return now + (this.lap - me) / Math.max(0.3, this.trend + (all - this.trend) * w);
  }

  private slack(c: Contender<T>, now: number) { return clamp((c.usual - COMMIT - 4 - now) * RECOVER, 0, SLACK); }

  private choose(now: number, me: number, at: readonly number[], theirs: number, dt: number) {
    this.since += dt;
    const cur = this.list[this.index];
    if (this.done || (!cur.out && (now < 10 || this.since < 8))) return;
    let pick = -1, nearest = Infinity;
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i];
      if (c.out) continue;
      const lost = Math.max(0, this.even(c, now, c.most) - at[i], me - at[i] - 3);
      const miss = Math.max(0, c.best - theirs, theirs - c.most) + lost;
      if (miss < (i === this.index ? 4.5 : 3)) { pick = i; break; }
      if (miss < nearest) { nearest = miss; pick = i; }
    }
    if (pick >= 0 && pick !== this.index) { this.index = pick; this.since = 0; this.turn = 3; }
    this.foe = pick < 0 ? null : this.list[pick].who;
  }

  update(now: number, dt: number, me: number, at: readonly number[]) {
    if (!this.list.length) return this.out;
    me -= this.owed;
    if (this.earning) {
      this.extra += me - this.last - this.trend * dt;
      if (this.extra > 0) { const add = Math.min(this.extra, Math.max(0, MOST_OWED - this.owed)); this.owed += add; me -= add; this.extra = 0; }
    } else this.extra = 0;
    const L = this.lap, moved = this.earning ? this.trend : clamp((me - this.last) / dt, 0.2, 1.8);
    this.last = me;
    if (now > 2.5) {
      this.seen += dt;
      this.form += (moved - this.form) * Math.min(1, dt / Math.min(3, 2 + this.seen));
      this.trend += (moved - this.trend) * Math.min(1, dt / Math.min(12, 3 + this.seen));
    }
    const theirs = this.heading(now, me);
    this.choose(now, me, at, theirs, dt);
    const tail = this.list[this.list.length - 1], behind = now > 3 ? this.even(tail, now, tail.most) - tail.from - me : 0;
    this.engaged = 1 - smooth((behind - 4) / 5);
    const foe = this.list[this.index], gap = at[this.index] - me;
    const lead = theirs - verdict(theirs, foe.usual, foe.best, foe.most);
    if (!this.done) {
      if (now > 6 && (this.leads ? lead < -0.25 : lead > 0.35 && gap < 3)) {
        if ((this.turn += dt) > (this.leads ? 1 : 4)) { this.leads = !this.leads; this.turn = 0; }
      } else this.turn = Math.max(0, this.turn - dt);
      if (now > 10 && (L - Math.max(me, at[this.index])) / Math.max(0.5, this.trend) < COMMIT) {
        this.done = true;
        let first = verdict(theirs, foe.usual, foe.best, foe.most);
        if (gap < 0 && first < theirs) first = Math.max(first, Math.min(foe.most, theirs + clamp(-gap / Math.max(0.5, this.trend), 0.2, 0.6)));
        this.list.forEach((c, i) => {
          const left = L - at[i], calm = (time: number) => clamp(time, now + left / (Math.max(c.rate, this.steady(c, c.usual)) * 1.06), now + left / (Math.min(c.rate, this.steady(c, c.usual)) * 0.94));
          const time = i < this.index ? c.usual : i === this.index ? calm(first) : calm(Math.max(now + left / this.steady(c, c.usual), first + 1.2 * (i - this.index)));
          c.fixed = clamp(time, c.best, c.most);
        });
      }
    }
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i], p = at[i], top = this.steady(c, c.best), low = this.steady(c, c.most);
      let r: number;
      if (c.fixed) r = clamp((L - p) / Math.max(1.5, c.fixed - now), c.rate - 0.2, c.rate + 0.2);
      else {
        const own = this.steady(c, c.usual) + 0.15 * clamp(this.even(c, now, c.usual) - p, -0.6, 0.6);
        r = own;
        if (i >= this.index && this.engaged > 0) {
          const k = smooth((now - 2) / 5) * this.engaged, slack = this.slack(c, now);
          if (i === this.index) {
            const o = aim(p / L, this.leads, clamp(lead * 0.9 * this.trend, -1.3, 1.3), this.seed);
            const diff = me + o - p, yieldTo = gap > -0.1 && o < -0.1;
            r += (clamp((this.form + this.trend) / 2 + 0.22 * clamp(diff, yieldTo ? -0.8 : -0.5, p > L * 0.7 ? 0.3 : 0.7), low * 0.88, top * 1.1) - r) * k;
          } else {
            const back = Math.min(at[this.index], me) - 1.3 * (i - this.index) - p;
            r += (Math.min(r, Math.max(low * 0.94, foe.rate + 0.15 * back)) - r) * k;
            if (this.chase > 0) r += (chaseRate(r, top, back, this.chase) - r) * k;
          }
          r = Math.max(r, low + 0.3 * clamp(this.even(c, now, c.most) - slack - p, -3, 0.5));
          r = Math.min(r, top + 0.3 * clamp(this.even(c, now, c.best) + slack - p, -0.5, 3));
        }
      }
      c.rate += (r - c.rate) * Math.min(1, dt * 1.2);
      this.out[i] = c.rate;
    }
    return this.out;
  }
}

interface Rung { limit: Float32Array; accel: number;   rate: number }

export class Ladder {
  rungs: Rung[] = [];
  clock: Float32Array;
  lap: number;
  private t: Track;

  constructor(t: Track, base: Form, lap: number, from: number, to: number, shape: (f: Form) => Form = (f) => f) {
    this.t = t; this.lap = lap;
    const steps = clamp(Math.ceil((to / from - 1) / 0.12), 1, 6);
    let k = 1, mid = base;
    for (let i = 0; i <= steps; i++) {
      const want = lap * to * (from / to) ** (i / steps);
      let f = shape(scaled(base, k)), took = t.lap(f);
      for (let n = 0; n < 8 && Math.abs(took / want - 1) > 0.01; n++) {
        k = clamp(k * (took / want) ** 1.3, 0.4, 2);
        f = shape(scaled(base, k)); took = t.lap(f);
      }
      if (this.rungs.length && lap / took < this.rungs.at(-1)!.rate * 1.01) continue;
      this.rungs.push({ limit: t.ceiling(f), accel: f.accel, rate: lap / took });
      if (i === Math.round(steps / 2)) mid = f;
    }
    if (this.rungs.length === 1) this.rungs.push({ ...this.rungs[0], rate: this.rungs[0].rate * 1.01 });
    this.clock = t.clock(mid);
    const total = this.clock[t.n - 1] || 1;
    for (let i = 0; i < t.n; i++) this.clock[i] *= lap / total;
  }

  at(s: number) {
    const t = this.t, u = clamp(s / t.gap, 0, t.n - 1), i = Math.min(t.n - 2, Math.floor(u));
    return this.clock[i] + (this.clock[i + 1] - this.clock[i]) * (u - i);
  }

  drive(d: { profile: Float32Array; accel: number; quick: Float32Array | null; quickAccel: number; mix: number }, rate: number) {
    const R = this.rungs;
    let i = 0;
    while (i < R.length - 2 && rate > R[i + 1].rate) i++;
    const a = R[i], b = R[i + 1];
    d.profile = a.limit; d.accel = a.accel; d.quick = b.limit; d.quickAccel = b.accel;
    d.mix = clamp((rate - a.rate) / (b.rate - a.rate), 0, 1);
  }
}
