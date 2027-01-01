import type { Plan, PRoom } from '../plan.ts';
import { shared } from './adopt-on.ts';
import { authorship } from './fixtures-place.ts';
import type { Floor, Laid } from './pass.ts';
import { applyFinishSet, finishSet, styleOf, type FinishSet } from './surfaces-sets.ts';
import { hash } from './surfaces-tone.ts';
import type { Lane } from './wide.ts';
import { layStore, storeOf, type Store } from './wide-homestore-layout.ts';

const laid = new WeakMap<Plan, Map<number, Store>>();
export const storeIn = (plan: Plan, room: number): Store | undefined => laid.get(plan)?.get(room);

function mend(f: Floor, r: PRoom, was: Laid): Laid | undefined {
  laid.get(f.plan)?.delete(r.i);
  const t = storeOf(f, r, was.items);
  if (!t) return undefined;
  const got = layStore(f, r, t, was.items);
  if (!got) return undefined;
  let m = laid.get(f.plan);
  if (!m) laid.set(f.plan, (m = new Map()));
  m.set(r.i, t);
  return got;
}

function homely(f: Floor, t: Store): FinishSet | undefined {
  if (t !== 'pantry' && t !== 'linen' && !(f.use === 'house' && t === 'household')) return undefined;
  const base = finishSet('storage', styleOf(f), hash(f.b.id)), { wall, wood } = base.palette;
  return {
    ...base, id: `homestore/${t}`, keeps: true, floor: { mat: t === 'pantry' ? 'luxury_vinyl_plank' : 'wood_plank' }, walls: { mat: 'painted_drywall', colour: wall },
    ceiling: { shape: 'flat', mat: 'painted_plaster', colour: 0xe4ded2 }, baseboard: { colour: wood, height: 0.12, kit: false }, trim: { colour: wood, crown: false },
  };
}

export const lane: Lane = {
  mend,
  after: {
    finish(f, r, fin, finishFor) {
      const t = storeIn(f.plan, r.i);
      if (!t || !shared('cut4-surfaces') || typeof fin?.wall !== 'string' || fin.ceil === 'sky' || fin.ceil === 'dome' || fin.look?.classic) return undefined;
      if (fin.floor.startsWith('lib:own:') || fin.wall.startsWith('lib:own:') || (r.look && authorship(f, r) === 'kept')) return undefined;
      const set = homely(f, t);
      return set && applyFinishSet(r, set, fin, finishFor, {});
    },
  },
};
