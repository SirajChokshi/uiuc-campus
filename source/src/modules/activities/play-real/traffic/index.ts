import type { Install } from '../contract.ts';
import { arm, tickLoose } from './loose.ts';
import { Crowd } from './people.ts';
import { watchRiders } from './riders.ts';

export const install: Install = (ctx, real) => {
  const road = ctx.services.pedestrians?.roadside;
  const crowd = road ? new Crowd(ctx, real, road, ctx.rng('real-traffic')) : null;
  arm(); watchRiders(ctx);
  return { update(dt) { crowd?.update(dt); tickLoose(dt, ctx.services.vehicles); } };
};
