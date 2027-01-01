import type { Kit } from '../../kit.ts';
import type { Content, Item } from '../../site.ts';
import { flatten, simple } from './batch.ts';
import { gateway, lampDressing, parkAvenue, roundabout } from './civic.ts';
import { clockCorner, rearTerrace, sailPatio, theatreForecourt } from './corners.ts';
import { marketGarden, taylorMural } from './market.ts';
import { density } from './pieces.ts';
import { Planner } from './place.ts';
import { downtownPlaza } from './plaza.ts';
import { beerGarden, sidePatio, taylorWalk } from './taylor.ts';

const PLAIN = new Set(['cafe-table', 'lounge-table', 'light-pole', 'bench', 'picnic-table', 'garden-rail', 'patio-fence', 'curb-planting', 'basket']);

export default {
  views: [
    { name: 'plaza', eye: [-1379.4, 1.7, -1240.2], at: [-1375.4, 1.6, -1224.1] },
    { name: 'garden', eye: [-1341.3, 1.7, -1086.8], at: [-1347.7, 2.3, -1071] },
    { name: 'clock', eye: [-1387, 1.7, -1161], at: [-1385.6, 2.8, -1168] },
    { name: 'taylor', eye: [-1374.4, 1.7, -1100.6], at: [-1350.4, 2.2, -1093.4], time: 21 },
    { name: 'market', eye: [-1240.8, 1.7, -1021.2], at: [-1258.6, 1.6, -1022.6] },
  ],
  plan(s) {
    const P = new Planner(s), low = s.quality === 'low', f = low ? 0.5 : s.quality === 'medium' ? 0.7 : 0.85;
    const shifts = new Map<Item, [number, number]>();
    for (const group of [[downtownPlaza], [clockCorner], [sidePatio, taylorWalk, beerGarden], [marketGarden], [rearTerrace], [parkAvenue]]) {
      for (const piece of group) piece(P);
    }
    for (const piece of [taylorMural, roundabout, gateway, theatreForecourt, sailPatio, lampDressing]) piece(P);
    for (const it of s.items) {
      const draw = it.draw, [u, v] = shifts.get(it) ?? [0, 0], plain = low && PLAIN.has(it.kind);
      it.draw = (k: Kit) => {
        density.f = f;
        if (plain && k.near) simple(k, it, draw, [u, v]); else k.at(u, 0, v, 0, () => draw(k));
        if (!k.near) flatten(k);
      };
    }
  },
} satisfies Content;
