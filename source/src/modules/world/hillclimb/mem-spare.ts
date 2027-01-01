import { spare } from '../../../core/hillclimb/mem/spare.ts';
import type { WaterU } from '../realism/water-surface.ts';

export function spareWater(renderer: unknown, U: WaterU) {
  spare(U.waves, renderer); spare(U.noise, renderer);
  spare(U.fieldTex, renderer, () => { U.field = new Uint8Array(0); });
}
