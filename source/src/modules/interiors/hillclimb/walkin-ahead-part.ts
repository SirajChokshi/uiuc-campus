import type { PartMaker } from './walkin-api.ts';
import { Foresee } from './walkin-ahead.ts';

const make: PartMaker = (w) => {
  const c = w.ctx, O = w.owner;
  if (c.config.capture || !c.renderer || !c.assets || !O.heroes?.size || typeof O.stream !== 'function') return null;
  const ahead = new Foresee(w);
  return { ahead, rest: () => ahead.rest() };
};
export default make;
