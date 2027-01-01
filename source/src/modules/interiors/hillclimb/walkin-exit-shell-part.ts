import type { Part, PartMaker } from './walkin-api.ts';
import { Keeper } from './walkin-exit-shell-keep.ts';

const make: PartMaker = (w) => {
  if (!w.ctx.renderer || !w.ctx.scene || w.ctx.config.capture) return null;
  const k = new Keeper(w);
  const part: Part & { exitShell: Keeper } = {
    exitShell: k,
    tick: (dt) => k.tick(dt),
    opened: () => k.follow(),
    crossed: () => k.follow(),
    closed: () => k.follow(),
    rest: () => k.clear(),
  };
  return part;
};
export default make;
