import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Parked, parkStats } from './stgthree-park.ts';

let parked: Parked | null = null;

export const lane: Lane = {
  open(ctx: Ctx) {
    const r: Any = ctx.renderer;
    if (ctx.config.capture || !(r?._nodes?.nodeBuilderCache instanceof Map) || !(r._objects?._renderObjects instanceof Set) || typeof r._textures?._destroyTexture !== 'function') return;
    parked = new Parked(r, ctx.scene);
    cut.notes.stgthreePark = parkStats;
  },
  lateUpdate(dt: number) {
    if (!parked) return;
    try { parked.tick(dt); } catch (e) { parked = null; console.warn('[stgthree] park off', e); }
  },
};
