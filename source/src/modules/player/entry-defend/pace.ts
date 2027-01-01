import type { Result, Went } from '../brawl/api.ts';
import type { Field, Part } from '../fray/api.ts';
import type { Foe } from '../melee/foe.ts';
import type { Move } from '../melee/rules.ts';

const SPENT = 0.35;
const BEATEN = 0.15;
const WAIT = 0.45;
const LIE = 0.15;
const LESSON = 16;
const HURRY = 1.5;

interface Bout { fell: number; rose: boolean }
const bouts = new WeakMap<Foe, Bout>();

const casual = (f: Foe) => !f.scripted && !f.timid && !f.civilian && !f.body.officer && f.mind?.profile.level === 'street';

export function paced(f: Foe, m: Move, r: Result, earned: boolean): Result {
  const b = bouts.get(f);
  if (!b || (r.outcome !== 'knockdown' && r.outcome !== 'stagger')) return r;
  const g = f.g, left = g.health / g.maxHealth;
  if ((r.outcome === 'knockdown' && left < SPENT) || ((earned || m.heavy) && left < BEATEN)) {
    r.damage += g.health; g.health = 0; r.outcome = 'ko';
  } else if (r.outcome === 'knockdown' && b.fell > 0) {
    r.outcome = 'stagger';
  }
  return r;
}

export class Pace implements Part {
  private F: Field;
  private idle = 0; private taught = false;
  constructor(F: Field) { this.F = F; }

  joined(f: Foe) {
    if (!casual(f)) return;
    if (this.F.foes.length <= 1) { this.idle = 0; this.taught = false; }
    bouts.set(f, { fell: 0, rose: false });
    f.wait = Math.min(f.wait, 0.4);
    if ((Number(f.body.id) || 0) % 3 !== 0) f.taunt = false;
  }
  ended(f: Foe) { bouts.delete(f); }

  sees() { this.idle = 0; this.taught = false; }

  struck(f: Foe, _m: Move, r: Result) {
    const b = bouts.get(f);
    if (!b) return;
    this.idle = 0; this.taught = false;
    if (r.outcome === 'knockdown' && f.state === 'down') {
      b.fell++; b.rose = true;
      f.len = Math.min(f.len, Math.max(1, f.doll.showing) + LIE);
    } else if (r.outcome === 'blocked' && f.state === 'circle' && !f.answering && f.fights && f.exposed <= 0 && f.dist < 2.4 && this.F.foes.length === 1) {
      f.reply(0.18);
    }
  }

  harm(f: Foe, _m: Move, damage: number) {
    if (!bouts.has(f) || this.F.foes.length > 1) return damage;
    return this.idle > 1.5 ? Math.min(damage, LESSON) : damage;
  }

  threw(f: Foe, _m: Move, went: Went, again: boolean) {
    if (!bouts.has(f)) return again;
    if (went === 'hit') this.taught = true;
    if (again) return again;
    if (went === 'hit' || went === 'miss') f.len = Math.max(f.t + 0.3, f.len - 0.2);
    return again;
  }

  tick(dt: number) {
    this.idle += dt;
    if (this.taught && this.idle > 1.5) return;
    for (const f of this.F.foes) {
      const b = bouts.get(f);
      if (!b || f.state !== 'circle') continue;
      if (b.rose) { b.rose = false; f.wait = Math.min(f.wait, 0.15); f.cover = Math.min(f.cover, 0.4); }
      if (f.cover > 0.6 && !f.answering) f.cover = 0.6;
      if (f.wait > WAIT && f.exposed <= 0) f.wait = Math.max(WAIT, f.wait - dt * HURRY * 4);
      else if (f.wait > 0 && f.exposed <= 0) f.wait -= dt * HURRY;
    }
  }
}
