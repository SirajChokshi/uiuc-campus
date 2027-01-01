import type { Kind } from '../../packs/encounters/common.ts';
import getaway from './getaway/index.ts';
import joyride from './joyride/index.ts';
import prankster from './prankster/index.ts';
import { roadside } from './scene.ts';

export const ROADSIDE: Kind<any>[] = [roadside(prankster), roadside(getaway), roadside(joyride)];
