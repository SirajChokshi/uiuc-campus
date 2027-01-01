import type { Slice } from '../api.ts';
import { block } from './block.ts';
import { crowd } from './crowd.ts';
import { errand } from './errand.ts';
import { spill } from './spill.ts';
import { works } from './works.ts';

export const slice: Slice = { kinds: [block, works, spill, crowd, errand] };
