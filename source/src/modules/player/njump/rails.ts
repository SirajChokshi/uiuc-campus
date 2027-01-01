import { RAPIER, type Tag } from '../../../core/physics.ts';
import { isFrontStep } from '../../signage/blur/steptag.ts';

const RAIL = /rail|fence|chain|guard|^wood$|^gate$|^screen$/i;
const DRESSED = /^[^:]+:([^:]+):\d+$/;
const DRESSED_FIXTURE = /^(fire|art|monument|marker|wayfind\w*|totem|standard|mast|sail-mast|post|lights|banner|clock|street-clock|swings|evergreens?|conifers?)$/;
const DRESSED_FURNITURE = /^(bar|lounge|patio|curbside|nook|garden)$/;
const NARROW = 1.6;

const pieces = new Map<string, string>();

export function kindOf(t: Tag | undefined) {
  if (!t) return '';
  if (t.kind !== 'prop' || !t.id) return t.kind;
  let k = pieces.get(t.id);
  if (k === undefined) {
    k = DRESSED.exec(t.id)?.[1] ?? t.kind;
    if (DRESSED_FIXTURE.test(k)) k = 'sign';
    else if (DRESSED_FURNITURE.test(k)) k = 'table';
    else if (/wall|bed|planter/.test(k)) k = 'prop';
    pieces.set(t.id, k);
  }
  return k;
}

export const isRail = (kind: string) => RAIL.test(kind);

export function shopFurniture(t: Tag | undefined, c: RAPIER.Collider) {
  if (t?.kind !== 'storefront' || isFrontStep(t) || c.shapeType() !== RAPIER.ShapeType.Cuboid) return false;
  const e = c.halfExtents();
  return !!e && Math.min(e.x, e.z) * 2 < NARROW;
}
