import type { XZ } from '../../../../core/data.ts';
import { definePack, type PackActivity, type PackHost } from '../../packs.ts';
import { examTrip } from '../../play-remix/exam/index.ts';
import { findLot } from './lot.ts';
import { parkingTrip } from '../../play-remix/parking/index.ts';
import { PARKING } from './parking.ts';
import { scenicTrip } from '../../play-remix/scenic/index.ts';
import { afterCount, isCar, isCompact, tickAfter } from './trip.ts';

let host: PackHost | undefined;

export default definePack({
    kinds: {
      precision_parking: { color: '#6aa8ff', icon: 'taxi', fits: isCompact },
      driving_school: { color: '#7ad65a', icon: 'book', fits: isCar },
      scenic_tour: { color: '#3fd1a8', icon: 'photo', fits: isCar },
    },
    build(w) {
      host = undefined;
      if (w.sites.graph('car').empty) return [];
      const S = w.ctx?.services, W = S?.world;
      const out: PackActivity[] = [], taken: XZ[] = [];
      const add = (make: () => PackActivity | null) => {
        try { const a = make(); if (a) { out.push(a); taken.push(a.at); } } catch (e) { console.warn('[roadtrips]', e); }
      };
      add(() => {
        const lot = findLot(w.sites, W?.parkingStalls ? (x, z, r) => W.parkingStalls!(x, z, r) : undefined,
          S?.nature ? (p, r) => S.nature.treesNear(p[0], p[1], r + 1.5).some((t) => Math.hypot(t.x - p[0], t.z - p[1]) < (t.trunk || 0.3) + r) : undefined);
        return lot && parkingTrip(lot, () => host?.completions(PARKING) ?? 0);
      });
      add(() => examTrip(w, [...taken]));
      add(() => scenicTrip(w, [...taken]));
      return out;
    },
    setup(h) { host = h; },
    update(dt) { if (afterCount()) tickAfter(dt); },
  });
