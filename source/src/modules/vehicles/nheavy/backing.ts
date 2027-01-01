import { mix, ramp } from '../drive/tune.ts';

export const backingLock = (v: number) => mix(1, 0.8, ramp(v, 3.5, 8));
