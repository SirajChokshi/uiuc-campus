import type { Slice } from '../api.ts';
import { ambush } from './ambush.ts';
import { lure } from './lure.ts';
import { late, stray } from './stray.ts';
import { prank } from './thief.ts';

export const slice: Slice = { kinds: [stray, late, prank, lure, ambush] };
