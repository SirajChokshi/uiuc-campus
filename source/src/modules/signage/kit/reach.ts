import { depthOf, heightOf, slotOf, widthOf, type Fixture } from '../fixtures.ts';

const SMALL = new Set(['wall_lamp', 'barber_pole', 'bollard', 'trash_can', 'planter', 'sandwich_board', 'bike_rack', 'bench', 'patio_heater', 'display_rack']);
const TRIM = new Set(['sill', 'cornice', 'transom', 'bulkhead']);
const sizeOf = (f: Fixture) => Math.max(widthOf(f), heightOf(f), depthOf(f));

export function reachOf(f: Fixture) {
  if (f.kit) return Infinity;
  const size = sizeOf(f);
  if (f.oneOff) return size < 1.5 ? 220 : Infinity;
  if (SMALL.has(f.type)) return Math.min(160, 60 + size * 60);
  return slotOf(f.type) === 'post' || slotOf(f.type) === 'fascia' ? Infinity : Math.min(400, 120 + size * 60);
}

export const fineReach = (f: Fixture) => (f.oneOff ? 1 : SMALL.has(f.type) || TRIM.has(f.type) ? 0.65 : 1);

export function casts(f: Fixture, d: number) {
  if (f.kit) return f.kit.type === 'storefront' ? d < 70 : (f.kit.type === 'cornice' || f.kit.type === 'pier') && d < 20;
  if (depthOf(f) < 0.3 || sizeOf(f) < 1.2 || SMALL.has(f.type)) return false;
  return d < (f.oneOff ? 60 : 40);
}
