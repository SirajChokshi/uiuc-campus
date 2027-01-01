import type { Finish } from '../looks/stage.ts';
import type { Plan } from '../plan.ts';
import { shared } from './adopt-on.ts';
import { authorship } from './fixtures-place.ts';
import { workshopFinish } from './rule-workshop.ts';
import type { Trade } from './rule-workshop-trades.ts';
import { applyFinishSet } from './surfaces-sets.ts';
import { mendRoom } from './wide-trade-rooms.ts';
import type { Lane } from './wide.ts';

const dressed = new WeakMap<Plan, Map<number, Trade>>();

export const lane: Lane = {
  mend(f, r, laid) {
    if (r.kind === 'kitchen' || r.kind === 'kitchen_pro') return undefined;
    const got = mendRoom(f, r, laid);
    if (!got) return undefined;
    const { sort, call, text } = got.a;
    if ((sort === 'shop' || sort === 'maker') && call && !/ambulance/.test(text)) {
      let m = dressed.get(f.plan);
      if (!m) dressed.set(f.plan, (m = new Map()));
      m.set(r.i, call.trade);
    }
    return got.laid;
  },
  after: {
    finish(f, r, fin, finishFor) {
      const t = dressed.get(f.plan)?.get(r.i);
      if (!t || !shared('cut4-surfaces') || typeof fin?.wall !== 'string' || fin.ceil === 'sky' || fin.ceil === 'dome' || fin.look?.classic) return undefined;
      if (fin.floor.startsWith('lib:own:') || fin.wall.startsWith('lib:own:') || (r.look && authorship(f, r) === 'kept')) return undefined;
      const set = workshopFinish(f, r, t), out: Finish = applyFinishSet(r, set, fin, finishFor, {});
      if (set.ceiling.shape === 'open' && out.ceil !== 'open' && fin.ceil === 'open' && !set.ceiling.variant) Object.assign(out, { ceil: 'open', roof: fin.roof, rc: fin.rc, deep: fin.deep, lamp: fin.lamp });
      return out;
    },
  },
};
