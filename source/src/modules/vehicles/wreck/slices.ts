import { slice as rollover } from '../drive-rollover/index.ts';
import { slice as dents } from './dents/index.ts';
import { slice as paint } from './paint/index.ts';
import { slice as lamps } from './lamps/index.ts';
import { slice as glass } from './glass/index.ts';
import { slice as panels } from './panels/index.ts';
import { slice as debris } from './debris/index.ts';
import { slice as smoke } from './smoke/index.ts';
import { slice as limp } from './limp/index.ts';
import { slice as heavy } from './heavy/index.ts';
import { slice as bendy } from './bendy/index.ts';
import { slice as bike } from './bike/index.ts';
import { slice as bikeride } from './bikeride/index.ts';
import { isHeavy, live, only } from './kinds.ts';
import type { Slice } from './state.ts';

export const BIKES: readonly Slice[] = [bike, bikeride];
export const BIKES_ON = live(BIKES);
export const BENDY_ON = live([bendy]);

export const SLICES: readonly Slice[] = [dents, paint, lamps, glass, panels, debris, smoke, limp, rollover,
  only((v) => isHeavy(v) && !v.trailer, heavy), only((v) => !!v.trailer, bendy)];
