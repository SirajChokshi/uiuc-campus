import type { Building } from '../core/data.ts';
import type { InsetCut } from '../core/insets.ts';
import type { Ctx } from '../core/types.ts';
import { wayOf } from '../modules/buildings/storefronts/wall-cut-walk.ts';
import { wallCutsOf } from '../modules/buildings/storefronts/wall-cut.ts';

type Solid = (x: number, y: number, z: number) => Building | null;

export const outsideRecesses = (ways: readonly InsetCut[], solid: Solid): Solid =>
  (ways.length ? (x, y, z) => (ways.some((w) => w.has(x, y + 1, z)) ? null : solid(x, y, z)) : solid);

export const recessWays = (ctx: Ctx): InsetCut[] => wallCutsOf(ctx).flatMap((c) => wayOf(c) ?? []);
