import { memcap } from '../core/memcap/index.ts';
import { canUpload } from '../core/preload-upload.ts';
import { compressStats, compressor } from '../core/slim/compress.ts';
import type { Ctx } from '../core/types.ts';
import { cut, type Any, type Lane } from './api.ts';
import { Early, furniture, roomIn } from './mppix-early.ts';


let early: Early | null = null;

export const lane: Lane = {
  start(ctx: Ctx) {
    const I: Any = ctx.services.interiors;
    if (ctx.config.capture || !I?.lib || !canUpload(ctx.renderer)) return;
    const room = () => (I.fading || I.moving || I.transit > 0 ? 0 : roomIn(memcap));
    early = new Early(ctx.renderer, () => (compressStats.on ? compressor() : null), room);
    early.add(furniture(I.lib));
    cut.notes.mppix = early.stats;
  },
  lateUpdate(dt) { early?.step(dt); },
};
