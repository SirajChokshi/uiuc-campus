import type { PartView } from './view.ts';
import { view as bridges } from './bridges/view.ts';
import { view as earthworks } from './earthworks/view.ts';
import { view as power } from './power/view.ts';
import { view as construction } from './construction/view.ts';
import { view as industry } from './industry/view.ts';
import { view as fuel } from '../storefronts/apron-wear.ts';
import { view as creek } from '../creek/view.ts';
import { view as cemetery } from './cemetery/view.ts';

export const VIEWS: Record<string, PartView> = { bridges, earthworks, power, construction, industry, fuel, creek, cemetery };
