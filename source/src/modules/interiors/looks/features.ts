import type { FurnishOpts, Item } from '../furnish.ts';
import type { Rect } from '../geom.ts';
import type { PRoom, Plan } from '../plan.ts';
import type { Stage } from './stage.ts';

export function placeFeatures(_plan: Plan, _r: PRoom, _o: FurnishOpts): { taken: Rect[]; items: Item[] } { return { taken: [], items: [] }; }

export const SHELL_FEATURES = new Set(['glass_walls', 'curtain_wall', 'interior_windows', 'brick_accent']);

export function drawFeatures(_st: Stage) {}
