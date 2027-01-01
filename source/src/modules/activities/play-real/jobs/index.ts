import type { Install } from '../contract.ts';
import { watchRides } from '../hard-play-realsweep/rides.ts';
import { rosterOf, SOURCE } from './enrol.ts';
import { stepPerson } from './staff.ts';

export const install: Install = (ctx, real) => {
  const r = rosterOf(real);
  ctx.events.on('real:enrolled', ({ person }) => { if (person && person.source !== SOURCE) stepPerson(ctx, r, person); });
  const rides = watchRides(ctx, real);
  return { update: (dt) => { r.update(dt); rides.update?.(dt); } };
};
