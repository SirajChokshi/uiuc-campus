import { owned } from '../sites/_owned.ts';
import type { Building, Facade } from '../../../core/data.ts';

export interface Fix { levels: number; floorHeight: number; groundFloorHeight: number; facade?: Partial<Facade> }

export const FIXES: Record<string, Fix> = {
  'osm:way/265508797': {
    levels: 2, groundFloorHeight: 4.5, floorHeight: 4.2,
    facade: { windowStyle: 'punched', groupSize: 1, widthIsGroup: true, windowWidth: 2.8, windowHeight: 2.5, sillHeight: 0.9, bayWidth: 4, bays: 3, frameColor: '#3a3c40', muntins: [3, 2], surround: ['sill'], features: ['cornice', 'storefront', 'piers'] },
  },
  'osm:way/265508795': { levels: 2, groundFloorHeight: 4.2, floorHeight: 4 },
};

const WINDOW = ['windowWidth', 'windowHeight', 'sillHeight', 'bayWidth', 'glazing', 'groupSize', 'widthIsGroup', 'bays', 'muntins', 'surround'] as const;

export function correctWorks(b: Building): Building {
  const X = FIXES[b.id];
  if (!X || owned(b.id) || !b.provenance || b.provenance.status === 'fixture' || b.landmark) return b;
  if (b.provenance.overridden?.some((k) => /^(levels|height|floorHeight|groundFloorHeight|facade|panels|bands|parapets|parts|columns|canopies|entrances|absent|roof\.(parapet|shape|eaves|skirt)|gables|openings)/.test(k))) return b;
  const o: Building = { ...b, levels: X.levels, floorHeight: X.floorHeight, groundFloorHeight: X.groundFloorHeight };
  if (b.facade && X.facade) {
    const f = { ...b.facade };
    if (X.facade.windowStyle !== f.windowStyle) for (const k of WINDOW) delete f[k];
    o.facade = { ...f, ...X.facade };
  }
  return o;
}
