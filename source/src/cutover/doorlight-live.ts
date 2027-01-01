import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { Hooks } from './doorlight-hooks.ts';



const found = Object.values(import.meta.glob<{ doorLight?: (ctx: Ctx) => Any; DoorLight?: Any }>('../modules/render/hillclimb/walkin-light.ts', { eager: true }))[0];

export function suspendLive(ctx: Ctx, env: Any): () => void {
  const Live = found?.DoorLight;
  if (typeof Live !== 'function' || typeof found.doorLight !== 'function') return () => {};
  const D = found.doorLight(ctx);
  if (!(D instanceof Live) || typeof D.rest !== 'function') return () => {};
  const held = D.place;
  D.rest();
  const H = new Hooks();
  let next = held;
  H.wrap(D, 'hold', () => (p: Any) => { next = p; });
  H.wrap(D, 'before', () => () => {});
  H.wrap(D, 'after', () => () => {});
  H.wrap(D, 'rest', () => () => { next = null; });
  return () => {
    H.off();
    D.progress?.jump?.(!!env.inside);
    if (next) D.hold(next);
  };
}
