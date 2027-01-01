
import { inPolygon } from '../../../core/geo.ts';
import type { Mass, Model } from '../model.ts';
import { interiorPoint } from '../poly.ts';

const REACH = 0.5;
const PILLAR = 0.2;

export function onPillars(m: Model, q: Mass) {
  if (q.grounded) return false;
  return m.masses.some((o) => o !== q && o.area < q.area * PILLAR && o.y0 < q.y0 - REACH && o.y1 > q.y0 - REACH && inPolygon(q.poly, ...interiorPoint(o.poly).p));
}

export function postFoot(m: Model, q: Mass, x: number, z: number, foot: number) {
  if (q.grounded) return foot;
  let y = -Infinity;
  for (const o of m.masses) if (o !== q && o.y0 < q.y0 && o.y1 > y && inPolygon(o.poly, x, z)) y = Math.min(q.y0, o.y1);
  return y > -Infinity ? y : Math.min(m.base, q.foot) - 1.5;
}
