import type { MaterialKey } from './api.ts';
import type { LayoutKind } from './layout.ts';

export interface Surface {
  space: 'ground' | 'wall' | 'object';
  vary: number;
  grime: number;
  shuffle?: boolean;
  layout?: LayoutKind;
  dry?: boolean;
  drift?: [number, number, number];
  kind?: 'glass' | 'water';
  base?: number;
}

const ground = (vary: number, grime: number, shuffle = true, drift?: Surface['drift']): Surface => ({ space: 'ground', vary, grime, shuffle, drift });
const wall = (vary: number, grime: number, extra: Partial<Surface> = {}): Surface => ({ space: 'wall', vary, grime, ...extra });
const object = (vary = 0.04): Surface => ({ space: 'object', vary, grime: 0 });
const inside = (layout?: LayoutKind): Surface => ({ space: 'wall', vary: 0, grime: 0, layout, dry: true });
const roof = (vary: number, grime: number): Surface => ({ space: 'ground', vary, grime });

export const SURFACES: Record<MaterialKey, Surface> = {
  asphalt: ground(0.1, 0.1),
  concrete: wall(0.07, 0.14),
  sidewalk: ground(0.07, 0.12, false),
  pavers: ground(0.08, 0.12, false),
  gravel: ground(0.1, 0.08),
  dirt: ground(0.1, 0.1, true, [1.08, 1, 0.92]),
  grass: ground(0.12, 0, true, [1.16, 1.02, 0.82]),
  mulch: ground(0.1, 0),
  sand: ground(0.07, 0.04),
  water: { space: 'ground', vary: 0.08, grime: 0, kind: 'water', dry: true },
  snow: ground(0.03, 0),
  brick_red: wall(0.06, 0.14, { drift: [1.05, 1, 0.95] }),
  brick_brown: wall(0.08, 0.14),
  brick_tan: wall(0.06, 0.14),
  limestone: wall(0.04, 0.16),
  sandstone: wall(0.08, 0.16),
  granite: wall(0.03, 0.06),
  stucco: wall(0.05, 0.14),
  siding: { ...wall(0.03, 0.08), base: 0xd6d2c6 },
  metal_panel: { ...wall(0.03, 0.06), base: 0x9a9ea1 },
  terracotta: wall(0.04, 0.12),
  glass: wall(0.05, 0, { kind: 'glass' }),
  glass_dark: wall(0.05, 0, { kind: 'glass' }),
  roof_slate: roof(0.06, 0.1),
  roof_shingle: roof(0.06, 0.1),
  roof_membrane: roof(0.1, 0.2),
  roof_metal: roof(0.05, 0.1),
  roof_copper: roof(0.1, 0.1),
  wood: object(0.06),
  bark: object(0.1),
  steel: object(0.03),
  paint: { ...object(0.01), base: 0xe0e0de },
  fabric: { ...object(0.04), base: 0xa8a49c },
  floor_wood: inside('courses'),
  floor_tile: inside('grid'),
  floor_carpet: { ...inside(), base: 0x5f6468 },
  floor_terrazzo: inside('grid'),
  wall_paint: { ...inside(), base: 0xdcd8ce },
  ceiling_tile: inside(),
};

export function extraSurface(name: string, key: MaterialKey, indoor: boolean | undefined): Surface {
  const s: Surface = { ...SURFACES[key], shuffle: false, drift: undefined, dry: indoor ?? SURFACES[key].dry };
  if (indoor && /marble|_concrete$|wood_panel|acoustic_panel/.test(name)) s.layout = 'grid';
  if (/^carpet$|broadloom|turf/.test(name)) s.shuffle = true;
  return indoor ? sheltered(s) : s;
}

export const sheltered = (s: Surface): Surface => (s.kind ? s : { ...s, vary: 0, grime: 0, drift: undefined, shuffle: s.shuffle || s === SURFACES.concrete || s === SURFACES.stucco });
