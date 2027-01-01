import type { Part, PartMaker } from './walkin-api.ts';
import { Swing, type Walking } from './walkin-swing.ts';
import type { Keeper } from './walkin-swing-door.ts';

const make: PartMaker = (w): Part | null => {
  const ctx = w.ctx, G = globalThis as { __inwalk?: Walking & { leaves?: Swing | null } };
  if (ctx.config.capture || !ctx.renderer || !ctx.camera || typeof ctx.render !== 'function') return null;
  let s: Swing | null = null, of: Walking | null = null;
  return {
    tick(dt) {
      const W = G.__inwalk;
      if (!W) return;
      if (W !== of) { s?.stop(); of = W; s = W.leaves = W.soft ? new Swing(ctx, W, w.owner as unknown as Keeper) : null; }
      s?.tick(dt);
    },
    rest() { s?.stop(); },
  };
};
export default make;
