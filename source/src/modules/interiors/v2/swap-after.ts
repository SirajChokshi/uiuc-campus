import type { Npc } from '../furnish.ts';
import type { Library } from '../library.ts';
import type { Choice } from '../match.ts';
import type { Plan } from '../plan.ts';

const STOOL = 'furn_hd_clinic_stool';
export type Lend = (kind: string) => Choice | null;

function lender(lib: Library): Lend {
  return (kind) => {
    const local = lib.match.at({ building: 'osm:way/1374550510', tenants: [], rooms: ['exam_room'], own: ['exam_room'] })?.filter((l) => l.m.e.id === STOOL);
    const c = local?.length ? lib.choose(kind, STOOL, { local }) : null;
    return c && c.e.id === STOOL && !lib.broken.has(c.key) ? c : null;
  };
}

const later = new WeakMap<Plan, (npcs: Npc[], lend: Lend) => void>();
export const afterMixing = (plan: Plan, fn: (npcs: Npc[], lend: Lend) => void) => { later.set(plan, fn); };
export function mixed(plan: Plan, npcs: Npc[], lib?: Library) {
  const fn = later.get(plan);
  if (!fn) return;
  try { fn(npcs, lib ? lender(lib) : () => null); } catch (err) { console.warn('[interiors] v2 swap.after', err); }
}
