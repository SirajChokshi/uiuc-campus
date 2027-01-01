import type { MakeLayer } from './api.ts';
import { make as track } from './track/index.ts';
import { make as sweep } from './sweep/index.ts';
import { make as squad } from './squad/index.ts';
import { make as cutoff } from './cutoff/index.ts';
import { make as takedown } from './takedown/index.ts';
import { make as cordon } from './cordon/index.ts';
import { make as tips } from './tips/index.ts';
import { make as extra1 } from './extra1/index.ts';
import { make as extra2 } from './extra2/index.ts';

export const PURSUIT: MakeLayer[] = [track, sweep, squad, cutoff, takedown, cordon, tips, extra1, extra2];
