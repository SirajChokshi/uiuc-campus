import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { bridge, rests } from './inbind-awake.ts';
import { Inbind } from './inbind.ts';



let tick: (() => void) | null = null, bound: Inbind | null = null;

export const lane: Lane = {
  start(ctx: Ctx) {
    const q = ctx.config.params, off = new Set((q.get('inbind') ?? '').split(','));
    if (off.has('off') || q.get('inside') === 'off' || q.get('inlight') === 'off' || ctx.config.capture) return;
    const I = Inbind.start(ctx, off);
    if (!I) return;
    bound = I;
    cut.notes.inbind = I.stats;
    (globalThis as { __inbind?: Inbind }).__inbind = I;
    if (!off.has('-awake') && rests(q)) tick = bridge(ctx, () => [cut.engine, (globalThis as Any).__inlight], I.stats);
  },
  lateUpdate() { bound?.prune(); tick?.(); },
};
