import type { MakeLayer } from '../pursuit/api.ts';
import { make as sight } from './sight/index.ts';
import { make as hide } from './hide/index.ts';
import { make as swap } from './swap/index.ts';
import { make as bait } from './bait/index.ts';
import { make as night } from './night/index.ts';
import { make as map } from './map/index.ts';
import { make as extra3 } from './extra3/index.ts';
import { make as extra4 } from './extra4/index.ts';

export const EVADE: MakeLayer[] = [sight, hide, swap, bait, night, map, extra3, extra4];
