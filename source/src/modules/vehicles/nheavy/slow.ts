import { mix, ramp } from '../drive/tune.ts';

export const dragUnderBrake = (brake: number, sp: number) => (brake > 0 && brake < 0.5 ? (mix(2.6, 1, ramp(sp, 0.5, 3)) + sp * 0.022) * (1 - brake / 0.5) : 0);
