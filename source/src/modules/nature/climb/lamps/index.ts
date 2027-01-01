import type { Cells, Grown } from '../../realism/planting-grow.ts';
import { foliage, type Foliage, type V } from './mesh.ts';
import { wildDrape, wildShrub, wildThicket, wildWeed } from './wild.ts';

export const WILD_KINDS = ['wild_shrub', 'wild_thicket', 'wild_drape', 'wild_weed'] as const;
export type WildKind = (typeof WILD_KINDS)[number];

type Sink = { cells: Cells; pos: number[]; nor: number[]; uv: number[]; tint: number[]; look: number[]; idx: number[] };
const grower = (f: (F: Foliage, l: number) => Grown) => (g: Sink, l: number) => {
  const m = f(foliage(g.cells), l);
  for (const k of ['pos', 'nor', 'uv', 'tint', 'look', 'idx'] as const) for (const v of m[k]) g[k].push(v);
};
export const WILD: Record<WildKind, (g: Sink, l: number) => void> = {
  wild_shrub: grower(wildShrub), wild_thicket: grower(wildThicket), wild_drape: grower(wildDrape), wild_weed: grower(wildWeed),
};
export const WILD_SIZE: Record<WildKind, V> = {
  wild_shrub: [1.2, 1.0, 1.2], wild_thicket: [2.6, 2.5, 2.6], wild_drape: [2.4, 1.8, 0.6], wild_weed: [0.6, 0.35, 0.6],
};
