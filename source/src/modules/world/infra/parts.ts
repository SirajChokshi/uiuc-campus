import type { Part } from './types.ts';
import { part as fuel } from './fuel/index.ts';
import { part as bridges } from './bridges/index.ts';
import { part as earthworks } from './earthworks/index.ts';
import { part as rail } from './rail/index.ts';
import { part as power } from './power/index.ts';
import { part as construction } from './construction/index.ts';
import { part as industry } from './industry/index.ts';
import { part as creek } from '../creek/index.ts';
import { part as signwalls } from './grounds/sign-walls.ts';
import { part as grounds } from './grounds/ncsa-grounds.ts';
import { part as cemetery } from './cemetery/index.ts';

export const PARTS: Part[] = [fuel, bridges, earthworks, rail, power, construction, industry, creek, cemetery, grounds, signwalls];
