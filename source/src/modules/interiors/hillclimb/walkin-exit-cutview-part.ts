import { porchHost } from '../../../core/hillclimb/walkin-exit-cutview-host.ts';
import type { Part, PartMaker } from './walkin-api.ts';
import { Keeper } from './walkin-exit-cutview-keep.ts';

const make: PartMaker = (w) => {
  const host = porchHost.offer;
  if (!host || w.ctx.config.capture) return null;
  const k = new Keeper(w, host);
  Object.assign(host.stats, { keeper: k.stats });
  const part: Part & { keeper: Keeper } = { keeper: k, tick: (dt) => k.tick(dt), rest: () => k.clear() };
  return part;
};
export default make;
