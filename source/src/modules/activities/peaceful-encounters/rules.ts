import { allows } from '../../../core/peaceful.ts';
import { ENCOUNTERS } from '../peaceful-missions/encounters.ts';
import { classifyStep, missionAllowed, planAllowed, stepAllowed } from '../peaceful-missions/index.ts';
import type { Kind } from '../packs/encounters/common.ts';
import type { Plan } from '../plan.ts';

type Named = Pick<Kind<unknown>, 'id' | 'kind' | 'name' | 'description'>;
export const missionOf = (k: Named) => ({ id: `encounters-${k.id}`, kind: k.kind, name: k.name, description: k.description });

const ROUGH = /(^|[-_:\s])(snatch\w*|bandit\w*|rob|robb\w*|thieves|ambush\w*|cutoff|pit|ram|tackle|knock\w*|breakin|hotwire|loot|brawl\w*|spar\w*|fugitive|flee\w*)([-_:\s]|$)/i;

export const encountersPeaceful = () => !allows('mission');

export function encounterAllowed(k: Named | string): boolean {
  if (allows('mission')) return true;
  const id = typeof k === 'string' ? `encounters-${k}` : `encounters-${k.id}`;
  if (Object.hasOwn(ENCOUNTERS, id)) return missionAllowed(id);
  if (typeof k === 'string') return missionAllowed(id) && !ROUGH.test(k);
  return missionAllowed(missionOf(k)) && !ROUGH.test(`${k.id} ${k.kind} ${k.name}`);
}

export function variantAllowed(id: string, v: string, asks = ''): boolean {
  if (allows('mission')) return true;
  const key = `encounters-${id}:${v}`;
  if (!encounterAllowed(id) || !missionAllowed(key)) return false;
  if (Object.hasOwn(ENCOUNTERS, key)) return true;
  return !ROUGH.test(v) && (!asks || stepAllowed(`encounters-${id}`, asks) && classifyStep('encounters-', asks) === 'friendly');
}

const filtered = new WeakMap<readonly unknown[], readonly unknown[]>();
export function allowedVariants<T>(id: string, list: readonly T[], of: (v: T) => string, asks?: (v: T) => string): readonly T[] {
  if (allows('mission')) return list;
  const had = filtered.get(list) as T[] | undefined;
  if (had) return had;
  const kept = list.filter((v) => variantAllowed(id, of(v), asks?.(v)));
  const out = kept.length === list.length ? list : kept;
  filtered.set(list, out);
  return out;
}

export const offerAllowed = (k: Named, label: string) => allows('mission') || (encounterAllowed(k) && stepAllowed(`encounters-${k.id}`, label));
export const encounterPlanAllowed = (k: Named, plan: Plan) => allows('mission') || (encounterAllowed(k) && planAllowed(missionOf(k), plan.steps));

export const thiefFightAllowed = () => allows('fight') && missionAllowed('entry-thief-scuffle');
export const unseatAllowed = () => allows('harm') && missionAllowed('entry-thief-unseat');
export const sparAllowed = (bout = 'sparring-club') => allows('fight') && missionAllowed('sparring-club') && missionAllowed(bout);
export const castHurtable = () => allows('harm');

export const roadsideAllowed = (id: string) => allows('mission') || (Object.hasOwn(ENCOUNTERS, `encounters-${id}`) && encounterAllowed(id));

export const RETRY_AFTER = 1;
