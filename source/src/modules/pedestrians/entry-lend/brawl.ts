import { peacefulStarts } from '../../player/peaceful-start/start.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Fighter, FighterState, MeleeEnd } from '../../player/melee/api.ts';
import type { Agent } from '../agent.ts';
import type { SayKind } from '../api.ts';
import { bout, verdict, type Bout, type Outcome } from '../ntrap/verdict.ts';
import { fresh } from '../reactions/lines.ts';
import { traitsOf } from '../reactions/mind.ts';
import type { Sim } from '../sim.ts';

export const MOST = 3;
export const DRAWS = 0.5, SECOND = 0.6;
const AFTER: [number, number] = [4, 7], AGAIN: [number, number] = [3, 5];
const REACH = 11;
const HEALTH = [0.8, 0.65], HARM = [0.75, 0.65];

export const SHOUTS = {
  pal: ['Hey! Hands off my friend!', 'You picked the wrong bar for that!', 'Back off! I\'ve got this!', 'Nobody shoves my friends around!'],
  stranger: ['Alright, now I\'m in!', 'Not in my bar, you don\'t!', 'That\'s enough! I\'m stepping in!'],
  back: ['Okay, okay, we\'re done!', 'Easy! I\'m backing off!', 'Forget it, you win.', 'I\'m out. Keep the table.'],
};

export interface Brawler {
  readonly a: Agent;
  readonly home: V3;
  readonly bout: FighterState;
  readonly seen: Bout;
  yieldIn: number;
  joined: boolean;
  out: Outcome | null;
}

export interface Bar<B extends Brawler> {
  readonly sim: Sim;
  me(): V3;
  open(): boolean;
  hostile(): readonly Fighter[];
  free(a: Agent): boolean;
  sees(a: V3, b: V3): boolean;
  enlist(a: Agent, health: number, harm: number): B | null;
  end(b: B): void;
}

const far = (p: V3, q: V3) => Math.hypot(p.x - q.x, p.z - q.z);
const heat = (a: Agent) => { const t = traitsOf(a.look.seed ?? a.id, false, a.look.outfit); return t.courage + t.temper; };

export class Brawl<B extends Brawler> {
  private bar: Bar<B>;
  private rng: () => number;
  private side: B[] = [];
  private all: B[] = [];
  private first: B | null = null;
  private age = 0; private due = 0; private more = 0; private came = 0;
  private lull = 0; private wait = 0; private kept = false; private fresh = 0;
  private beaten = 0; private cried = false;
  private tried = new Set<Agent>();
  draws = DRAWS;

  constructor(bar: Bar<B>, rng: () => number) { this.bar = bar; this.rng = rng; }
  private span([a, b]: [number, number]) { return a + (b - a) * this.rng(); }
  get size() { return this.side.length; }

  began(b: B) {
    if (this.side.includes(b) || !peacefulStarts()) return;
    if (!this.side.length) {
      this.all = []; this.first = b; this.age = this.lull = this.came = this.beaten = 0; this.cried = this.kept = false; this.fresh = 0; this.tried.clear();
      this.more = this.rng() < this.draws ? (this.rng() < SECOND ? 2 : 1) : 0;
      this.due = this.span(AFTER);
    }
    this.side.push(b); this.all.push(b);
  }

  verdict(b: B): Outcome | null {
    if (this.side.length < 2 || !this.side.includes(b)) return verdict(b.seen);
    if (this.age < this.fresh) return null;
    const all = bout();
    all.left = 0; all.away = Infinity;
    for (const o of this.side) { all.age = Math.max(all.age, o.seen.age); all.left = Math.max(all.left, o.seen.left); all.away = Math.min(all.away, o.seen.away); }
    all.lull = this.lull; all.taken = b.seen.taken; all.unanswered = b.seen.unanswered;
    const out = verdict(all);
    if (out) for (const o of this.side) if (o !== b) o.out = out;
    return out;
  }

  swung() { this.lull = 0; if (this.age > 1) this.kept = true; }
  struck(b: B) { if (this.side.includes(b)) for (const o of this.side) o.seen.unanswered = o.seen.taken = 0; this.lull = 0; }

  ended(b: B, why: MeleeEnd, gave = false) {
    const i = this.side.indexOf(b);
    if (i < 0) return;
    this.side.splice(i, 1);
    if (why !== 'ko' && !gave) return;
    this.beaten++; this.more = 0;

    const alone = this.side.length === 1, lost = b === this.first || alone || this.beaten >= this.all.length / 2;
    if (!lost) return;
    this.side.filter((o) => o.yieldIn < 0 && (o.joined || (alone && this.all.length > 1 && o.seen.left < 0.6))).sort((x, y) => heat(x.a) - heat(y.a)).forEach((o, k) => { o.yieldIn = 0.6 + k * 0.6; });
  }

  tick(dt: number) {
    if (!this.side.length) return;
    this.age += dt; this.lull += dt;
    if (this.side.length > 1) {
      let taken = 0, hits = 0;
      for (const o of this.side) { taken += o.seen.taken; hits += o.seen.unanswered; }
      for (const o of this.side) { o.seen.lull = this.lull; o.seen.taken = taken; o.seen.unanswered = hits; }
    }
    for (const o of this.side.slice()) {
      if (o.yieldIn < 0 || (o.yieldIn -= dt) > 0) continue;
      o.yieldIn = 0;
      if (o.bout === 'down' || o.bout === 'rising' || o.bout === 'stagger' || o.bout === 'strike') continue;
      if (!this.cried) { this.cried = true; this.shout(o.a, SHOUTS.back, 'panic'); }
      this.bar.end(o);
    }
    if (this.more <= 0 || this.age < this.due || (this.wait -= dt) > 0) return;
    this.wait = 0.5;
    if (this.age > this.due + 12 || !this.bar.open()) { this.more = 0; return; }
    if (!this.kept || this.lull > 6 || this.bar.hostile().length >= MOST) return;
    const lead = this.side[0];
    for (const { a, pal } of this.candidates(lead).slice(0, 3)) {
      const k = Math.min(this.came, HEALTH.length - 1), b = this.bar.enlist(a, HEALTH[k], HARM[k]);
      if (!b) { this.tried.add(a); continue; }
      b.joined = true; this.came++; this.more--; this.fresh = this.age + 6;
      this.began(b);
      this.due = this.age + this.span(AGAIN);
      this.shout(a, pal ? SHOUTS.pal : SHOUTS.stranger, 'annoyed');
      return;
    }
  }

  private candidates(lead: B) {
    const me = this.bar.me(), out: { a: Agent; pal: boolean; s: number }[] = [];
    for (const a of this.bar.sim.npcs) {
      const p = a.position;
      if (Math.abs(p.x - me.x) > REACH || Math.abs(p.z - me.z) > REACH || Math.abs(p.y - me.y) > 1.2 || this.tried.has(a)) continue;
      const d = far(p, me);
      if (d > REACH) continue;
      const h = heat(a), near = Math.min(...this.all.map((o) => far(o.home, p))), pal = near < 2.6;
      if (h < (pal ? 0.6 : 0.8) || !this.bar.free(a)) continue;
      out.push({ a, pal, s: h + (pal ? 0.8 : 0) - d * 0.08 - near * 0.05 });
    }
    return out.sort((x, y) => y.s - x.s).filter((c) => this.bar.sees(c.a.position, me) || this.bar.sees(c.a.position, lead.a.position));
  }

  private shout(a: Agent, lines: string[], kind: SayKind) {
    const c = this.bar.sim.crowd, text = fresh(this.rng, lines);
    a.lastSaid = c.now; c.floor(a, 2.6); c.host.quiet(3);
    if (c.out.shout) c.out.shout(a, text, kind); else this.bar.sim.say(a, text, kind);
  }
}
