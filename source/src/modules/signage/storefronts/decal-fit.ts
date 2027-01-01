
import type { Frontage } from '../layout.ts';
import { ARTS } from './arts.ts';

type Measured = { art?: unknown; mount?: unknown; signH?: unknown; signY?: unknown };
const drawn = (d: Measured) => typeof d.art === 'string' && Object.hasOwn(ARTS, d.art);
const onGlass = (mount: unknown) => mount === 'window' || mount === 'door';

export function onlyDecals(f: Pick<Frontage, 'ctl' | 'detail'>): boolean {
  const c = f.ctl ?? {}, d = (f.detail ?? {}) as Frontage['detail'] & Measured;
  const main = !!c.h || c.y !== undefined;
  if (main && !(drawn(d) && onGlass(c.mount))) return false;
  const more = (Array.isArray(d.extraSigns) ? d.extraSigns : []).filter((x) => x?.signY !== undefined) as Measured[];
  return (main || more.length > 0) && more.every((x) => drawn(x) && onGlass(x.mount));
}
