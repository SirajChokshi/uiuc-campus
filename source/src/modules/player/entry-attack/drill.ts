import type { Blow, Coming, Feet, Level, Profile, Result } from '../brawl/api.ts';
import type { Mind } from '../brawl/mind.ts';
import { FAIR, profileOf } from '../brawl/profile.ts';
import { big } from '../entry-defend/habit.ts';
import { BEHIND, slipFar, slipWay } from '../entry-defend/slip.ts';
import { Turf } from '../entry-tactics/ground.ts';
import type { Next } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import { clamp, type Move } from '../melee/rules.ts';

export const OFFICER = 'officer';

interface Drill {
  level: Level;
  gap: [number, number]; lead: number; floor: number; window: number;
  block: number; dodge: number; patience: number; counter: number; opening: number; string: number; trick: number; keep: number;
  cold: number; earned: number;
  set: number;
}

const D = (level: Level, t: [number, number, number, number, number], g: [number, number, number, number, number], k: [number, number, number], s: [number, number, number]): Drill => ({
  level, gap: [t[0], t[1]], lead: t[2], floor: t[3], window: t[4],
  block: g[0], dodge: g[1], patience: g[2], counter: g[3], opening: g[4],
  string: k[0], trick: k[1], keep: k[2], cold: s[0], earned: s[1], set: s[2],
});

const DRILLS: Drill[] = [
  D('easy', [1.4, 2.1, 1.25, 0.64, 0.52], [0.42, 0.15, 2, 0.55, 1.35], [0, 0, 1.75], [0.7, 1.15, 0.2]),
  D('normal', [1.3, 2.0, 1.2, 0.6, 0.48], [0.5, 0.2, 2, 0.65, 1.3], [0, 0, 1.8], [0.65, 1.15, 0.35]),
  D('normal', [1.2, 1.9, 1.15, 0.57, 0.45], [0.6, 0.25, 1, 0.8, 1.25], [0.1, 0.05, 1.85], [0.6, 1.2, 0.6]),
  D('hard', [1.1, 1.8, 1.1, 0.54, 0.43], [0.68, 0.3, 1, 0.9, 1.2], [0.15, 0.1, 1.9], [0.55, 1.2, 0.8]),
  D('hard', [1.0, 1.7, 1.08, 0.52, 0.41], [0.75, 0.35, 1, 1, 1.15], [0.2, 0.12, 1.95], [0.5, 1.2, 1]),
];

export const starsOf = (level: number | undefined) => (level !== undefined && level > 0 ? clamp(Math.round(level), 1, 5) : 0);

const drilled = new WeakMap<Profile, Drill>();

export function officerProfile(stars: number): Profile {
  const d = DRILLS[clamp(Math.round(stars), 1, 5) - 1], p = profileOf(d.level, 'brawler');
  Object.assign(p.tier, { gap: [...d.gap], lead: d.lead, floor: Math.max(FAIR + 0.05, d.floor), window: d.window, vary: 0.05, delay: 0, graze: 0.5 });
  Object.assign(p, { style: OFFICER, block: d.block, dodge: d.dodge, patience: d.patience, counter: d.counter, opening: d.opening, worth: 3, string: d.string, most: d.string > 0 ? 2 : 1, trick: d.trick, keep: d.keep, drift: 0.7, tough: 1 });
  drilled.set(p, d);
  return p;
}

const RUN = 0.8, WARY = 2.5;
const RESET = 0.7;

export class Officer {
  private f: Foe; private mind: Mind; private d: Drill; private clock: { readonly time: number };
  private last = -9; private run = 0; private wary = -9;
  private coming = false; private met = false; private slipped = -9;
  private moved = -9; private reset = 0; private look = 0; private behind = 2; private back = 0; private given = 0;
  private turf = new Turf();
  private feet: Feet = { keep: 1.7, drift: 0, pace: 1, ahead: 0 };

  static of(f: Foe, clock: { readonly time: number }) { const d = f.body.officer && f.mind ? drilled.get(f.mind.profile) : undefined; return d ? new Officer(f, f.mind!, d, clock) : null; }
  private constructor(f: Foe, mind: Mind, d: Drill, clock: { readonly time: number }) { this.f = f; this.mind = mind; this.d = d; this.clock = clock; f.taunt = false; }
  private get now() { return this.clock.time; }

  get pressed() { return this.now - this.wary < WARY || this.mind.read.mash > 0.4; }

  sees(c: Coming) {
    const f = this.f, gap = this.now - this.last;
    this.last = this.now; this.coming = true;
    if (c.counter || f.exposed > 0) { this.run = 0; return; }
    this.run = gap < RUN ? this.run + 1 : 1;
    if (this.run >= 3 || (this.run >= 2 && c.step <= 1)) this.wary = this.now;
    if (!f.fights || f.off >= BEHIND || big(c.m)) return;
    if (this.pressed) this.mind.read.mash = Math.max(this.mind.read.mash, 0.5);
    if (f.state === 'windup') { if (!f.braced && (this.pressed || f.rng() < this.d.set)) f.braced = true; return; }
    if (f.state !== 'circle' || f.slipping || f.answering) return;
    if (f.dist > 1.6 && c.impact <= 0.3 && this.now - this.slipped > 2.5 && f.rng() < this.d.dodge) {
      const way = slipWay(c.m);
      if (f.slip(way, slipFar(way), Math.max(0.1, c.impact))) { this.slipped = this.now; this.coming = false; }
    }
  }

  hit(m: Move, o: Blow, next: Next): Result {
    const f = this.f, seen = this.coming && this.now - this.last < 1, first = !this.met;
    this.coming = false; this.met = true;
    if (o.paid || !f.fights) return next(m, o);
    const earned = o.counter || f.exposed > 0;
    if (first && !seen && !earned) return next({ ...m, damage: m.damage * 0.5 }, o);
    const G = this.mind.defend;
    if (!earned && this.pressed) G.guard = Math.max(G.guard, 0.6);
    const k = earned ? this.d.earned : this.d.cold;
    const r = next({ ...m, damage: m.damage * k }, o);
    if (r.outcome === 'blocked' && this.pressed && f.state === 'circle' && !f.answering && f.exposed <= 0 && !this.mind.read.earned) {
      f.reply(Math.max(0.12, this.mind.read.locked - 0.25));
    }
    return r;
  }

  move(g: Feet | null, dt: number): Feet | null {
    const f = this.f, me = f.arena.me, p = f.position, T = this.mind.tactics;
    const fresh = this.now - this.moved > 0.1;
    this.moved = this.now;
    if (fresh) { this.reset = RESET; this.look = 0; this.back = 0; this.given = 0; }
    if (!g || f.closing || f.exposed > 0 || (f.arena.owed && f.arena.mark === f) || T.feinting || T.mending || f.crowd > 1) { this.reset = 0; this.back = 0; return g; }
    if (fresh) f.wait = Math.max(f.wait, this.d.gap[0] * 0.8);
    this.turf.tick(dt);
    const d = Math.max(f.dist, 0.05), dx = (me.x - p.x) / d, dz = (me.z - p.z) / d;
    if ((this.look -= dt) <= 0) { this.look = 0.25; this.turf.survey(f, me); this.behind = this.turf.room(f, me, -dx, -dz, 1.2); }
    const s = f.sight, o = this.feet;
    o.keep = g.keep; o.drift = g.drift; o.pace = g.pace; o.ahead = g.ahead ?? 0;
    const walking = s.action === 'guard' || s.action === 'block';
    if (fresh && this.d.block > 0.45) { f.cover = Math.max(f.cover, 0.4); f.guarding = true; }
    this.reset -= dt;
    let want = 0;
    const short = this.d.keep - d;
    if (f.wait > 0.2 && short > 0.1 && this.behind > 0.5 && !this.turf.astray && this.given < 1.2 && s.action !== 'attack' && Math.abs(p.y - me.y) < 0.4) want = Math.min(1.8, 0.5 + short * 3);
    if (walking && this.reset <= 0) want *= 0.8;
    this.back += clamp(want - this.back, -8 * dt, 8 * dt);
    if (this.back > 0.01) {
      this.given += this.back * dt;
      o.keep = Math.max(g.keep, this.d.keep);
      o.ahead = Math.min(o.ahead, -this.back);
    } else if (!walking || f.wait <= 0.2) this.given = Math.max(0, this.given - dt);
    return o;
  }
}
