import type { XZ } from '../../../core/data.ts';

export interface Known { at: XZ; out: number }
export interface Site {
  floor?: number;
  below?: number;
  doors: Known[];
}

export const SITES: Record<string, Site> = {
  'osm:way/138062529': { floor: 6.64, doors: [{ at: [-603.0, 646.1], out: 6.2 }, { at: [-557.2, 641.0], out: 6.615 }, { at: [-556.6, 624.7], out: 6.612 }, { at: [-542.6, 624.7], out: 6.663 }] },
  'osm:way/175621720': { floor: 2.58, doors: [{ at: [437.9, 89.1], out: 2.672 }, { at: [467.2, 65.6], out: 2.32 }, { at: [457.4, 108.5], out: 2.651 }] },
  'osm:way/293231596': { doors: [{ at: [1331.0, -74.4], out: 2.5 }, { at: [1420.3, -75.1], out: 2.633 }, { at: [1420.3, -65.7], out: 2.835 }] },
  'osm:way/1276521987': { doors: [{ at: [-835.8, 1955.9], out: 5.8 }, { at: [-838.5, 1905.5], out: 6.981 }] },
  'osm:way/144480164': { floor: 8.2, doors: [{ at: [-587.6, 875.4], out: 8.284 }, { at: [-546.4, 842.0], out: 8.025 }] },
  'osm:way/138062537': { below: 6.388, doors: [{ at: [-605.8, 517.0], out: 6.016 }, { at: [-549.1, 514.5], out: 6.388 }] },
  'osm:way/905651138': { floor: 4.85, doors: [{ at: [-612.4, -64.0], out: 4.807 }] },
  'osm:relation/8636142': { floor: 3.59, doors: [{ at: [637.9, 139.5], out: 3.574 }] },
  'osm:way/430892186': { doors: [{ at: [-886.4, 90.8], out: 3.4 }] },
  'osm:way/623506584': { floor: 3.13, doors: [{ at: [578.3, 110.7], out: 3.128 }] },
  'osm:way/562917800': { doors: [{ at: [-344.0, -68.2], out: 5.351 }] },
  'curide:springfield-third-nw': { doors: [{ at: [-711.7, -593.3], out: 1.439 }] },
  'osm:way/615878242': { doors: [{ at: [-1401.7, -804.5], out: 4.125 }] },
  'osm:way/265723529': { floor: 4.135, doors: [{ at: [-938.5, 642.4], out: 4.041 }] },
  'osm:way/151319476': { doors: [{ at: [1232.1, 1308.6], out: 6.476 }] },
  'osm:way/724636543': { below: 1.343, doors: [{ at: [1114.0, -1146.1], out: 1.343 }] },
  'osm:way/245340133': { floor: 3.227, doors: [{ at: [-1009.0, -792.1], out: 3.172 }] },
};
