import type { Blow, Coming, Feet, Profile, Result, Went, Who } from '../brawl/api.ts';
import type { MeleeEnd } from '../melee/api.ts';
import type { Foe } from '../melee/foe.ts';
import type { Mark, Move } from '../melee/rules.ts';
import type { Dodge, Next, Field, MakePart, Part, Push, Reeling } from './api.ts';
import { gang } from './gang.ts';
import { gangAim } from './gangaim.ts';
import { gangJoin } from './gangjoin.ts';
import { gangTurns } from './gangturns.ts';
import { cop } from './cop.ts';
import { copMoves } from './copmoves.ts';
import { copSquad } from './copsquad.ts';
import { room } from './room.ts';
import { roomWalls } from './roomwalls.ts';
import { later } from './later.ts';
import { eyesFight } from '../entry-eyes/index.ts';
import { inView, inViewGate, inViewLate } from '../entry-tactics/inview.ts';

const PARTS: MakePart[] = [inViewGate, cop, copMoves, copSquad, gang, gangTurns, gangAim, gangJoin, room, roomWalls, ...later, eyesFight, inViewLate];

export class Fray {
  private parts: Part[];
  constructor(field: Field, make: readonly MakePart[] = PARTS) { this.parts = make.map((m) => m(field)); this.field = field; }
  private field: Field;
  unseen(f: Foe, left: number) { return !!inView(this.field)?.unseen(f, left); }
  tick(dt: number) { for (const p of this.parts) p.tick?.(dt); }
  joined(f: Foe) { for (const p of this.parts) p.joined?.(f); }
  ended(f: Foe, why: MeleeEnd) { for (const p of this.parts) p.ended?.(f, why); }
  profile(w: Who, v: Profile | null) { for (const p of this.parts) if (p.profile) v = p.profile(w, v); return v; }
  turn(f: Foe, counter: boolean) { for (const p of this.parts) { const v = p.turn?.(f, counter); if (v !== undefined) return v; } return undefined; }
  rest(f: Foe, v: number) { for (const p of this.parts) if (p.rest) v = p.rest(f, v); return v; }
  feet(f: Foe, v: Feet | null, dt: number) { for (const p of this.parts) if (p.feet) v = p.feet(f, v, dt); return v; }
  choose(f: Foe, v: Move, counter: boolean, second: boolean) { for (const p of this.parts) if (p.choose) v = p.choose(f, v, counter, second); return v; }
  lead(f: Foe, m: Move, v: number) { for (const p of this.parts) if (p.lead) v = Math.max(Math.min(v, 0.42), p.lead(f, m, v)); return v; }
  threw(f: Foe, m: Move, went: Went, v: boolean) { for (const p of this.parts) if (p.threw) v = p.threw(f, m, went, v); return v; }
  sees(f: Foe, c: Coming) { for (const p of this.parts) p.sees?.(f, c); }
  hit(f: Foe, m: Move, o: Blow, next: Next, i = 0): Result {
    for (; i < this.parts.length; i++) { const p = this.parts[i]; if (p.hit) return p.hit(f, m, o, (mm, oo, how) => (how ? next(mm, oo, how) : this.hit(f, mm, oo, next, i + 1))); }
    return next(m, o);
  }
  struck(f: Foe, m: Move, r: Result) { for (const p of this.parts) p.struck?.(f, m, r); }
  push(f: Foe, v: Push) { for (const p of this.parts) if (p.push) v = p.push(f, v); return v; }
  harm(f: Foe, m: Move, v: number) { for (const p of this.parts) if (p.harm) v = p.harm(f, m, v); return v; }
  reel(f: Foe, m: Move, v: Reeling) { for (const p of this.parts) if (p.reel) v = p.reel(f, m, v); return v; }
  focus(v: Foe | null, was: Foe | null, dt: number) { for (const p of this.parts) if (p.focus) v = p.focus(v, was, dt); return v; }
  aim<T extends Mark & { foe?: Foe }>(v: T | null, marks: readonly T[], aim: number, counter: boolean) { for (const p of this.parts) if (p.aim) v = p.aim(v, marks, aim, counter); return v; }
  blow(f: Foe | null, v: Move, counter: boolean) { for (const p of this.parts) if (p.blow) v = p.blow(f, v, counter); return v; }
  dodge(v: Dodge) { let last: Part | undefined; for (const p of this.parts) if (p.dodge) { if ('dodgesLast' in p) last = p; else v = p.dodge(v); } return last?.dodge?.(v) ?? v; }
  strays(f: Foe, dt: number) { let last: Part | undefined; for (const p of this.parts) if (p.strays) { if ('yields' in p) last = p; else if (p.strays(f, dt)) return true; } return !!last?.strays?.(f, dt); }
}
