import type { Ctx } from '../../../core/types.ts';
import { addRiderTicker, setCanceller, setKnocker, setRefuser } from '../riders-shared/punch.ts';
import { asKnocker } from '../riders-scripted/index.ts';
import { Knocks, refuses } from './knocks.ts';

const knocks = new WeakMap<Ctx, Knocks>();
const of = (ctx: Ctx) => {
  let k = knocks.get(ctx);
  if (!k) knocks.set(ctx, (k = new Knocks(ctx)));
  return k;
};

setKnocker((ctx, v, punch) => of(ctx).knock(v, punch));
setRefuser(refuses);
setCanceller((ctx, v) => { asKnocker(() => knocks.get(ctx)?.cancel(v)); });
addRiderTicker((ctx, all, dt) => { knocks.get(ctx)?.tick(all, dt); });
