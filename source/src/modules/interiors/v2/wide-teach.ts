import type { Lane } from './wide.ts';
import { mendClass } from './wide-teach-class.ts';
import { draw } from './wide-teach-draw.ts';

export const lane: Lane = { mend: mendClass, after: { draw } };
