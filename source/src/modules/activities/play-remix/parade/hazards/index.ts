import { paradeAllows, paradeVariants } from '../../../peaceful-missions/jobs/parade.ts';
import { kind, type PlaceKind, type Slice, type Spot } from '../api.ts';
import { balloons } from './balloons.ts';
import { cart } from './cart.ts';
import { LEAD, LIMIT, withKit, type Hazard } from './common.ts';
import { detour } from './detour.ts';
import { foam } from './foam.ts';
import { kazoo } from './kazoo.ts';

type Any = Hazard<unknown>;
const any = <D>(z: Hazard<D>) => z as unknown as Any;
export const HAZARDS: Record<string, { z: Any; fits: PlaceKind[] }> = {
  kazoo: { z: any(kazoo), fits: ['arts', 'quad', 'street'] },
  foam: { z: any(foam), fits: ['engineering', 'greek', 'dorm'] },
  cart: { z: any(cart), fits: ['food', 'shops', 'library'] },
  detour: { z: any(detour), fits: ['class', 'street', 'engineering'] },
  balloons: { z: any(balloons), fits: ['sports', 'greek', 'quad'] },
};

export const hazard = kind<unknown>({
  id: 'hazard', variants: Object.keys(HAZARDS), lead: LEAD, limit: LIMIT, pairs: false, weight: 6,
  plan(p) {
    const where = p.place(p.on((p.from + p.to) / 2).at).kind;
    const all = paradeVariants('hazard', Object.keys(HAZARDS));
    const order = p.variant ? all.filter((v) => v === p.variant)
      : all.map((v) => ({ v, k: p.rng() + (HAZARDS[v].fits.includes(where) ? 0.4 : 0) + (v === 'detour' ? 0.4 : v === 'balloons' ? 0.2 : 0) - (p.used.includes(v) ? 3 : 0) })).sort((a, b) => b.k - a.k).map((q) => q.v);
    for (const v of order) {
      const { z } = HAZARDS[v], q = z.plan(p);
      if (!q) continue;
      const at = p.on(q.s).at;
      return { s: q.s, at, place: p.place(at), variant: v, seconds: z.seconds, data: q.data };
    }
    return null;
  },
  make(h, spot: Spot) {
    if (!paradeAllows('hazard', spot.variant)) return { begin() { h.done({ score: 0, title: '', skip: true }); }, tick() {}, goal: () => '' };
    const inc = HAZARDS[spot.variant].z.make(h, spot);
    return spot.variant === 'cart' ? inc : withKit(h, spot, inc);
  },
});

export const slice: Slice = {
  looks: ['kazoo', 'kazooFlat', 'barrel', 'foam', 'cone', 'cartToppled', 'supplies', 'repair', 'detour', 'barrier', 'balloons', 'waterBalloon', 'waterBalloons'],
  kinds: [hazard],
};
