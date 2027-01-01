import { shading as dents } from './dents/shading.ts';
import { shading as paint } from './paint/shading.ts';
import { shading as lamps } from './lamps/shading.ts';
import { shading as glass } from './glass/shading.ts';
import { shading as panels } from './panels/shading.ts';
import { shading as debris } from './debris/shading.ts';
import { shading as limp } from './limp/shading.ts';
import { shading as heavy } from './heavy/shading.ts';
import { shading as bike } from './bike/shading.ts';
import { shading as bikeride } from './bikeride/shading.ts';
import type { Shading } from './shading.ts';

export const SHADERS: readonly Shading[] = [dents, paint, lamps, glass, panels, debris, limp, heavy];
export const BIKE_SHADERS: readonly Shading[] = [bike, bikeride];
