import { inPolygon } from '../../../../core/geo.ts';
import { pt2 } from '../../mesh.ts';
import type { City, Mass, Model } from '../../model.ts';
import { edgesOf } from '../../poly.ts';

const decks = new WeakMap<Mass, number>();

function fitDeck(city: City, m: Model, q: Mass, mi: number) {
  if (q.kind !== 'porch' || !q.grounded) return;
  let hi = -Infinity;
  for (const e of edgesOf(q.poly[0])) for (let s = 0; s <= e.len; s += Math.max(0.5, e.len / 20)) hi = Math.max(hi, city.groundY(...pt2(e, s)));
  const was = q.y0 + 0.1;
  if (hi < was - 0.01) return;
  let y = Math.min(hi + 0.06, Math.max(was, q.y1 - 2.5));
  for (const o of m.doors ?? []) {
    const sill = o.ground + o.rise;
    if (sill > was && inPolygon(q.poly, ...pt2(o.wall.e, o.s, 1))) y = Math.min(y, Math.max(was, sill));
  }
  if (y <= was) return;
  decks.set(q, y);
  for (const k of m.columns ?? []) if (k.under && k.mass === mi && k.y0 < y) { k.h -= y - k.y0; k.y0 = y; }
}

export const deckOf = (q: Mass) => decks.get(q) ?? q.y0 + 0.1;

export function fitDecks(city: City, m: Model) { m.masses.forEach((q, i) => fitDeck(city, m, q, i)); }
