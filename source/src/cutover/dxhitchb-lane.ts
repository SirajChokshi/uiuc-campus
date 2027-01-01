import { dx, type DxPart } from '../core/dx-sim3.ts';
import { cut, type Lane } from './api.ts';
import { ExitPrep } from './dxhitchb.ts';

let sw: DxPart | null = null, tries = 0, wait = 0;

export const lane: Lane = {
  start(ctx) {
    const s = dx('hitchb');
    if (!ctx.config.capture && cut.engine) sw = s;
  },
  lateUpdate(_dt, ctx) {
    if (!sw || wait-- > 0) return;
    wait = 15;
    try {
      if (ExitPrep.of(ctx, sw) || ++tries > 200) sw = null;
    } catch (e) { sw = null; console.warn('[dxhitchb] off', e); }
  },
};
