import type { AssetEntry } from '../../../core/assets.ts';
import { inPolygon } from '../../../core/geo.ts';
import { depthOf, widthOf, type Fixture } from '../fixtures.ts';
import type { Carrier, Frontage } from '../layout.ts';
import type { Spend } from './place.ts';
import { rebuilt } from './rebuilt.ts';
import type { Kit, PartType } from './spec.ts';

export const showcase = (e: AssetEntry | undefined) => !!e && (e.id.startsWith('sf_show_') || !!e.extra?.derived_by) && !rebuilt(e);

export const SHOWCASE_BUDGET = [{ copies: 2500, tris: 240_000, models: 200 }, { copies: 1500, tris: 120_000, models: 200 }];
export const spendOf = (c: Spend, fx: Fixture): Spend => (showcase(fx.entry) ? (c.showcase ??= { copies: 0, tris: 0, models: new Set() }) : c);

const coursed = (k: Kit) => !k.border && k.materials.some((m) => /brick|stone|block|masonry/.test(m) && !/panel|slab/.test(m));
export const courseFit = (type: PartType, k: Kit, sy: number, course?: number) => (course !== undefined && coursed(k) && type !== 'fascia_band' ? -2 * Math.abs(Math.log(sy / course)) : 0);
export const laysCourse = (type: PartType, k: Kit) => (type === 'pier' || type === 'blank_bay' || type === 'bulkhead') && coursed(k);

const DEEP = 0.6;
const CLEAR = 0.6;

function turnsAway(f: Frontage, k: Carrier, u: number, side: number) {
  const b = f.building;
  if (!b?.polygon?.[0]) return false;
  const solid = (along: number, off: number) => {
    const x = k.ox + k.tx * (u + along * side) + k.nx * off, z = k.oz + k.tz * (u + along * side) + k.nz * off;
    return inPolygon(b.polygon, x, z) || !!b.parts?.some((p) => p?.polygon?.[0] && inPolygon(p.polygon, x, z));
  };
  return solid(-0.4, -0.4) && !solid(0.4, -0.4) && !solid(0.4, 0.4);
}

export function clearOfCorner(f: Frontage, k: Carrier, fx: Fixture, u: number, face: number) {
  const deep = depthOf(fx), w = widthOf(fx);
  if (!showcase(fx.entry) || k.edge || deep < DEEP || (f.mode !== 'full' && f.mode !== 'office')) return u;
  const keep = Math.min(CLEAR * (deep + Math.max(0, face)), (k.len - w) / 2);
  if (keep <= 0) return u;
  if (u - w / 2 < keep && turnsAway(f, k, 0, -1)) return w / 2 + keep;
  if (k.len - u - w / 2 < keep && turnsAway(f, k, k.len, 1)) return k.len - w / 2 - keep;
  return u;
}
