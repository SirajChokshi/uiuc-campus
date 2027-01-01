import type { AuthoredSurvey, InteriorLayout } from '../../interiors/api.ts';
import type { Anchor, AnchorPlace } from '../api.ts';

const BUILDING = 'osm:way/621872387', SHOP = 'taco-bell';
const NEIGHBOURS = new Set(['int_sc_illini_media_building', 'int_underground_printing']);

export const servedElsewhere = (s: AuthoredSurvey, a: Anchor) => a.type === 'shop' && a.id === SHOP && NEIGHBOURS.has(s.id);

export function goneFrom(L: InteriorLayout, a: Anchor) {
  return a.type === 'shop' && a.id === SHOP && L?.buildingId === BUILDING && !L.floors?.some((f) => f?.rooms?.some((r) => r?.tenant === SHOP));
}

export const absentPlace = (level: number, a: Anchor): AnchorPlace => ({ level, floor: '', roomId: '', room: '', near: a.at ?? [0, 0], absent: true });
