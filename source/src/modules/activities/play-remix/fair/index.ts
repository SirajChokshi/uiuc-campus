import type { Session } from '../../packs.ts';
import type { Arena } from '../../packs/quadlife/arena.ts';
import { Fair } from '../../packs/quadlife/fair.ts';
import type { Venue } from '../../packs/quadlife/venues.ts';
import { rngFrom } from '../../sites.ts';
import { FairDay } from './game.ts';
import { KINDS } from './kinds.ts';
import { kindFor, switches, turnOf } from './round.ts';

export function nextFair(s: Session, attempt: number) {
  const sw = switches();
  return sw.kind ? kindFor(attempt, sw.kind) : kindFor(turnOf({ num: (k) => s.eco.num(k), set() {} }, s.completions(s.activity.id), s.retried));
}

export function openFair(s: Session, venue: Venue, rng: () => number, attempt: number): Arena {
  const sw = switches();
  const kind = sw.kind ? kindFor(attempt, sw.kind) : kindFor(turnOf(s.eco, s.completions(s.activity.id), s.retried));
  if (kind === 'classic') return new Fair(s, venue, rng, attempt);
  const first = s.plan.steps[0];
  if (first.intro) first.intro = [first.intro[0], KINDS[kind].hello];
  return new FairDay(s, venue, sw.seed ? rngFrom(`fair${sw.seed}`) : rng, attempt, kind, sw);
}
