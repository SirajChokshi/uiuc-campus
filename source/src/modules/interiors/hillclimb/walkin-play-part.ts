import { freeWalker, type Crosser } from '../../player/hillclimb/walkin-play.ts';
import type { PartMaker } from './walkin-api.ts';

const make: PartMaker = (w) => {
  const core = w as unknown as Crosser;
  if (typeof core.startLead !== 'function' || !w.ctx.services.player) return null;
  return freeWalker(w.ctx, core);
};
export default make;
