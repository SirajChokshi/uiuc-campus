import type { Ctx } from '../core/types.ts';
import type { Infeat } from '../modules/render/infeat.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Twins } from './infeat-bind.ts';
import { WalkAhead } from './infeat-walk.ts';

let walk: WalkAhead | null = null, twins: Twins | null = null, look = 0, tried = false, hooked = false;

export const lane: Lane = {
  start(ctx: Ctx) {
    const env: Any = ctx.services.env;
    Object.defineProperty(cut.notes, 'infeat', { enumerable: true, configurable: true, get: () => {
      const S = env?.host?.shared;
      return env?.indoor ? { ...S.infeat?.stats, ...(walk && { walk: S.interior.parts.foresight }), lit: !!S.interior?.active?.() } : null;
    } });
  },
  lateUpdate(dt: number, ctx: Ctx) {
    const F = (ctx.services.env as Any)?.host?.shared?.infeat as Infeat | undefined;
    if (!F) return;
    if (!tried) {
      const I = (globalThis as Any).__inbind;
      if (!I || !F.prepares) tried = true;
      else if (I.folk) { tried = true; twins = Twins.join(I, F); F.stats.twins = twins?.stats ?? null; }
      else if (!hooked && typeof I.join === 'function') {
        hooked = true;
        const join = I.join;
        I.join = function () {
          const ok = join.call(I);
          if (I.folk && !tried) { tried = true; twins = Twins.join(I, F); F.stats.twins = twins?.stats ?? null; }
          return ok;
        };
      }
    }
    F.frame(dt);
    const W = (globalThis as Any).__inwalk;
    if (W) (walk ??= new WalkAhead(F.baker)).tick(W);
    if (twins && (look -= dt) <= 0) { look = 0.5; twins.expect(); }
  },
};
