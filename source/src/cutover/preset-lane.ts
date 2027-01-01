import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { lightMovers, presetFor } from './preset.ts';
import { makeRoom } from './preset-room.ts';

if (typeof window !== 'undefined') (globalThis as Any).__slatePreset = () => presetFor(cut.ctx?.config.quality);

export const lane = {
  open(ctx: Ctx) {
    if ((ctx.renderer as Any).backend?.isWebGPUBackend) lightMovers(ctx.config.quality, ctx.config.params);
  },
  start(ctx: Ctx) {
    const p = cut.engine?.app?.preset;
    if (p) cut.notes.preset = p;
    if (p && (ctx.renderer as Any).backend?.isWebGPUBackend) makeRoom(presetFor(ctx.config.quality), ctx.config.params);
  },
};
