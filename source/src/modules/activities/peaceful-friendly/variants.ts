import { allows } from '../../../core/peaceful.ts';
import { FRIENDLY } from '../peaceful-missions/friendly.ts';
import { classify, missionAllowed, stepAllowed } from '../peaceful-missions/index.ts';

export function variantAllowed(mission: string, variant: string, text = ''): boolean {
  if (allows('mission')) return true;
  if (!missionAllowed(mission)) return false;
  const id = `${mission}:${variant}`;
  if (Object.hasOwn(FRIENDLY, id)) return FRIENDLY[id] === 'friendly';
  return classify({ id: `variant-${variant}`, kind: 'variant', name: text }) === 'friendly' && (!text || stepAllowed(mission, text));
}

export function allowedVariants<T>(mission: string, list: readonly T[], id: (v: T) => string = String, text?: (v: T) => string): T[] {
  return list.filter((v) => variantAllowed(mission, id(v), text?.(v)));
}

export function keepVariant<T extends string>(mission: string, id: T, list: readonly T[]): T {
  if (variantAllowed(mission, id)) return id;
  const i = Math.max(0, list.indexOf(id));
  for (let k = 0; k < list.length; k++) { const v = list[(i + k) % list.length]; if (variantAllowed(mission, v)) return v; }
  return id;
}
