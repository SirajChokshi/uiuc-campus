import type { Coming, Puppet, Slip, Went } from './api.ts';
import { Habits } from '../entry-attack/habits.ts';
import { clamp, type Move } from '../melee/rules.ts';

type Habit = 'mash' | 'turtle' | 'early' | 'heavy' | 'side';
const MEMORY: Record<Habit, [number, number]> = { mash: [1.5, 0.16], turtle: [4, 0.1], early: [7, 0.06], heavy: [4, 0.08], side: [6, 0.06] };
const HABITS = Object.keys(MEMORY) as Habit[];
const RUN = 0.9;
const AGAIN = 0.6;
const SETTLE = 0.35;

const chosen = (m: Move) => m.name === 'haymaker';
const lean = (w: Slip) => (w === 'left' ? -1 : w === 'right' ? 1 : 0);

export class Read {
  mash = 0; turtle = 0; early = 0; heavy = 0;
  side = 0;
  big = false;
  since = 9;
  whiff = false;
  wasted = false;

  habits = new Habits();

  private f: Puppet | null = null;
  private idle: Record<Habit, number> = { mash: 9, turtle: 9, early: 9, heavy: 9, side: 9 };
  private run = 0;
  private earnedSwing = false;
  private sum = 0; private count = 0;
  private way = 0; private age = 9; private met = -1; private into = 0; private threat: Puppet | null = null;
  private open = false; private mine = false; private lock = 0;
  private safe = 0;

  get locked() { return Math.max(0, this.lock); }
  get earned() { return this.safe > 0; }

  private add(h: Habit, v: number) {
    this[h] = clamp(this[h] + v, 0, 1);
    if (v > 0) this.idle[h] = 0;
  }

  tick(dt: number, f?: Puppet) {
    if (f) { this.f = f; this.habits.tick(f, dt); }
    this.since += dt; this.age += dt; this.lock -= dt; this.safe -= dt;
    const me = this.f, s = me?.sight;
    const down = !!me && (me.state === 'down' || me.state === 'rising' || me.state === 'out');
    if (s) {
      if (this.age < 1 && s.sinceDodge > this.age + 1) { this.open = false; this.lock = 0; this.age = 9; this.wasted = false; }
      if (s.action === 'block' && s.raised > 0.7 && !down) this.add('turtle', dt * 0.5);
      if (this.open) this.judge(s.action, s.raised);
    }
    if (down) return;
    for (const h of HABITS) {
      const [hold, rate] = MEMORY[h];
      if ((this.idle[h] += dt) < hold || !this[h]) continue;
      if (h === 'turtle' && s && (s.action === 'hurt' || s.stamina < 30) && this.idle[h] < 8) continue;
      const v = Math.max(0, Math.abs(this[h]) - rate * dt);
      if (h === 'side') { const k = v / Math.abs(this.side); this.sum *= k; this.count *= k; }
      this[h] = this[h] < 0 && v ? -v : v;
    }
  }

  swung(c: Coming, f?: Puppet) {
    if (f) this.f = f;
    const me = this.f, earned = c.counter || (!!me && me.exposed > 0), quick = this.since < RUN;
    if (this.since < 0.12 && chosen(c.m) && !this.big) this.run = Math.max(0, this.run - 1);
    this.run = quick ? this.run + 1 : 1;
    this.since = 0; this.big = !!c.m.heavy; this.earnedSwing = earned; this.whiff = false;
    if (earned) { if (chosen(c.m)) this.add('heavy', 0.12); return; }
    if (chosen(c.m)) { this.add('heavy', 0.36); return; }
    this.add('heavy', -0.12);
    let v = 0;
    if (quick) v += this.run > 2 ? 0.24 : 0.12;
    if (quick && c.step === 1) v += this.run > 2 ? 0.14 : 0.08;
    if (me && (me.incoming >= 0 || me.answering)) v += 0.22;
    if (v) this.add('mash', v);
  }

  missed(m: Move, f: Puppet, seen: boolean) {
    this.f = f;
    if (!seen) this.swung({ m, impact: m.impact, step: 1, counter: false }, f);
    this.big = !!m.heavy;
    this.whiff = this.big && !this.earnedSwing;
  }

  dodged(way: Slip, f: Puppet, from: Puppet) {
    if (this.open) this.settle();
    this.f = f; this.way = lean(way); this.age = 0; this.lock = AGAIN; this.open = true; this.wasted = false;
    this.threat = from; this.mine = from === f;
    this.met = from.incoming; this.into = this.met >= 0 ? from.t : 0;
  }

  private sideways() {
    this.sum = this.sum * 0.8 + this.way; this.count = this.count * 0.8 + 1;
    const share = Math.abs(this.sum) / this.count, k = clamp((share - 0.3) / 0.5, 0, 1) * clamp((this.count - 0.4) / 1.8, 0, 1);
    this.side = clamp(Math.sign(this.sum) * share * k, -1, 1) || 0;
    this.idle.side = 0;
  }

  private judge(action: string, raised: number) {
    if (this.met >= 0) {
      const o = this.threat!;
      if (o.state === 'strike' || o.state === 'recover') this.landed(o.went);
      else if (o.state !== 'windup' || this.age > 2) {
        this.met = -1;
      }
      return;
    }
    if (this.age < SETTLE) return;
    if (action === 'block' || raised > 0) { this.open = false; return; }
    this.settle();
  }

  private landed(went: Went) {
    this.open = false;
    if (went !== 'blocked') this.sideways();
    if (went === 'evaded') { this.lock = 0; this.safe = 1.2; this.add('early', this.into < 0.15 && this.met > 0.3 ? 0.2 : -0.2); }
    else if (went === 'blocked') this.safe = 0.8;
    else if (went === 'hit') this.add('early', 0.4);
  }

  private settle() {
    this.open = false;
    this.sideways();
    if (this.met >= 0) { this.add('early', 0.3); return; }
    this.add('early', 0.3);
    this.wasted = this.mine && this.age < 0.8 && this.safe <= 0;
  }

  threw(_m: Move, went: Went) {
    if (this.open && this.mine && this.met >= 0) this.landed(went);
    if (went === 'soaked') this.add('turtle', 0.3);
    else if (went === 'blocked') this.add('turtle', 0.05);
    else if (went === 'evaded') this.add('turtle', -0.15);
    else if (went === 'hit' && this.f && this.f.sight.stamina < 10 && this.idle.turtle < 1) this.add('turtle', 0.15);
    if (went === 'evaded') { this.lock = 0; this.safe = 1.2; }
    else if (went === 'blocked') this.safe = 0.8;
  }
}
