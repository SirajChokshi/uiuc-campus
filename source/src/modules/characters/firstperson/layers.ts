import type { Layer } from './types.ts';
import aside from './aside/index.ts';
import drive from './drive/index.ts';
import fight from './fight/index.ts';
import gait from './gait/index.ts';
import hold from './hold/index.ts';
import reach from './reach/index.ts';
import ride from './ride/index.ts';

export const LAYERS: Layer[] = [aside, gait, hold, reach, fight, ride, drive];
