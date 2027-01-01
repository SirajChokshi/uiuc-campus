import type { Vehicle } from '../../vehicles/api.ts';
import type { Person, Stage } from '../packs/encounters/stage.ts';
import { climbOn, type LateClimb } from './late.ts';

const late = new WeakMap<Person, LateClimb>();

export function seatHitcher(st: Stage, p: Person, v: Vehicle) {
  const k = p.actor && climbOn(st.ctx, p.actor, v, 'fare');
  if (k) late.set(p, k); else p.board(v, true, () => {});
}

export function stillClimbing(p: Person, dt: number) {
  const k = late.get(p);
  if (!k) return false;
  if (k.tick(dt)) return true;
  late.delete(p);
  return false;
}

export function settleHitcher(p: Person) { late.get(p)?.end(); late.delete(p); }
