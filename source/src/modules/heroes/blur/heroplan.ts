
import type { Budget, Candidate, Level } from '../budget.ts';
import { SIGHT, sightBand, sightLead, sightOn } from './heroplan-seen.ts';

export const BESIDE = {
  within: 40,
  street: 70,
  hold: 1.5,
  twice: 0.5,
  most: 0.3,
};

interface Seat { c: Candidate; goal: number; at: number; end: number }

const counted = (l: Level) => (l.shared || l.fetched ? 0 : l.dl);

let aboard = false;

export function ride(on: boolean) {
  const changed = on !== aboard;
  aboard = on;
  if (changed) sightOn(!on);
  return changed;
}

export const bandOf = (l: Level, b: Budget) => (b.reach > 1 && l.spare && l.reach <= BESIDE.street * b.reach ? BESIDE.within * b.reach : BESIDE.within);

export const letGo = (_c: Candidate, _k: number) => false;

const held = (c: Candidate, k: number) => c.shown >= 0 && c.shown <= k;
const inside = ({ c, goal }: Seat, b: Budget) => c.d <= bandOf(c.levels[goal], b) * (held(c, goal) ? BESIDE.hold : 1);

const within = (s: Seat, b: Budget) => inside(s, b) || s.c.d <= sightBand(s.c.levels[s.goal]) * (held(s.c, s.goal) ? SIGHT.hold : 1);

export const roomFor = (s: Seat, b: Budget) => (inside(s, b) ? 0.97 : SIGHT.memory);

export function beside<S extends Seat>(seats: readonly S[], b: Budget): { seats: S[]; credit: number } {
  const none = { seats: [], credit: 0 };
  if (b.ahead !== Infinity) return none;
  const near = seats.filter((s) => s.goal < s.at && s.c.levels[s.goal].tier === 0 && within(s, b));
  if (!near.length) return none;
  const lead = (s: Seat) => (inside(s, b) ? -1 : (s.c.d + 20) * sightLead(s.c.levels[s.goal]) * (held(s.c, s.goal) ? 0.8 : 1));
  near.sort((p, q) => lead(p) - lead(q));
  let mid = 0;
  for (const s of seats) if (s.at < s.end && s.c.levels[s.at].tier === 1) mid += counted(s.c.levels[s.at]);
  const credit = Math.min(mid * BESIDE.twice, b.download * BESIDE.most);
  return credit > 0 ? { seats: near, credit } : none;
}

export function afterMid<S extends Seat>(serve: (seats: S[], credit: number) => void) {
  let turn: (() => void) | null = null;
  return {
    arm(seats: readonly S[], b: Budget) {
      turn = () => { const { seats: near, credit } = beside(seats, b); if (credit > 0) serve(near, credit); };
    },
    before(s: S, k: number) {
      if (turn && s.c.levels[k]?.tier === 0) { const go = turn; turn = null; go(); }
    },
  };
}
