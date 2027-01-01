import type { Ctx } from '../../../core/types.ts';
import type { CounterLink, IndoorCounters } from '../packs.ts';
import type { Ritual } from '../plan.ts';

const INDOORS = /^Rub /;

export function keptInside(r: Ritual | undefined, S: Ctx['services']) {
  const id = r?.lore.site?.buildingId;
  return !!id && INDOORS.test(r!.act) && !S.interiors?.inside && !S.homes?.current && !!S.interiors?.canEnter?.(id);
}

export function keepInside<C extends IndoorCounters>(c: C, link: CounterLink, ctx: Ctx): C {
  const placed = c.placed.bind(c);
  c.placed = () => keptInside(link.rite(), ctx.services) || placed();
  return c;
}
