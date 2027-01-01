import type { Building } from '../../../core/data.ts';

export const CLOSED = new Set([
  'osm:way/284448718',
  'osm:way/609763806',
  'osm:way/643173292',
  'osm:way/523936746',
  'osm:way/643246833',
  'osm:way/234065277',
  'osm:way/898176306',
  'osm:way/620401497',
  'osm:way/899290170',
  'osm:way/1095269530',
  'osm:way/1164985613',
  'osm:way/1374867556',
  'osm:way/934117037',
  'osm:way/1317229993',
  'osm:way/402050779',
  'osm:way/1164985606',
  'osm:way/856838418',
  'new:abbott-ash-silo',
  'osm:way/332345529',
  'overture:-1323_363',
  'osm:way/286198562',
  'osm:way/613802809',
  'osm:way/1355563996',
  'osm:relation/12334906',
]);

const OPEN = /porte[- ]coch|canopy\b|bicycle parking|bike shelter/i, TANK = /\b(storage tanks?|silos?)\b/i;

export const noInterior = (b: Pick<Building, 'id' | 'name' | 'kind'>) => CLOSED.has(b.id) || (b.kind === 'canopy' && OPEN.test(b.name ?? '')) || (b.kind === 'utility' && TANK.test(b.name ?? ''));
