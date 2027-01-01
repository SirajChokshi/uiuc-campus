export const LAYERS = [
  { id: 'grass', key: 'grass', tile: 6, color: 0x4f6b2c, rough: 0.95 },
  { id: 'asphalt', key: 'asphalt', tile: 5, color: 0x55565a, rough: 0.88 },
  { id: 'concrete', key: 'concrete', tile: 4, color: 0xa39f96, rough: 0.85 },
  { id: 'sidewalk', key: 'sidewalk', tile: 3.048, color: 0xaaa69c, rough: 0.88 },
  { id: 'pavers', key: 'pavers', tile: 2.4, color: 0x8c5a48, rough: 0.85 },
  { id: 'gravel', key: 'gravel', tile: 3, color: 0x857c70, rough: 0.95 },
  { id: 'dirt', key: 'dirt', tile: 5, color: 0x6e5a44, rough: 0.97 },
  { id: 'mulch', key: 'mulch', tile: 3, color: 0x5a4030, rough: 0.97 },
  { id: 'sand', key: 'sand', tile: 4, color: 0xc2ad86, rough: 0.97 },
  { id: 'turf', key: 'grass', tile: 4, color: 0x3f6e2c, rough: 0.9 },
  { id: 'court', key: 'asphalt', tile: 4, color: 0x9a9a9a, rough: 0.8 },
  { id: 'crops', key: 'dirt', tile: 6, color: 0x6d6a3c, rough: 0.97 },
  { id: 'wood', key: 'wood', tile: 2, color: 0x7a5a3e, rough: 0.8 },
  { id: 'brick', key: 'brick_red', tile: 2, color: 0x8a4632, rough: 0.9 },
  { id: 'paint', key: 'paint', tile: 2, color: 0xffffff, rough: 0.7 },
  { id: 'solid', key: 'paint', tile: 2, color: 0xffffff, rough: 0.6 },
  { id: 'metal', key: 'steel', tile: 2, color: 0xffffff, rough: 0.4 },
  { id: 'glow', key: 'paint', tile: 2, color: 0xffffff, rough: 0.3 },
  { id: 'glow_always', key: 'paint', tile: 2, color: 0xffffff, rough: 0.3 },
  { id: 'pavers_grey', key: 'pavers', tile: 2.4, color: 0x8f8a82, rough: 0.85 },
  { id: 'stone', key: 'limestone', tile: 3, color: 0xbdb29c, rough: 0.85 },
  { id: 'track', key: 'asphalt', tile: 2, color: 0x9a9a9a, rough: 0.85 },
  { id: 'cast', key: 'limestone', tile: 1.5, color: 0xbdb29c, rough: 0.8 },
] as const;

export const SLAB = 1.524;

export type LayerId = (typeof LAYERS)[number]['id'];
export const L = Object.fromEntries(LAYERS.map((l, i) => [l.id, i])) as Record<LayerId, number>;

export interface Surf { layer: number; key: string; tint: number }
const S = (id: LayerId, key?: string, tint = 0xffffff): Surf => ({ layer: L[id], key: key ?? LAYERS[L[id]].key, tint });

const TABLE: Record<string, Surf> = {
  asphalt: S('asphalt'), paved: S('asphalt'), chipseal: S('asphalt'),
  concrete: S('concrete'), 'concrete:plates': S('sidewalk'), 'concrete:lanes': S('concrete'), cement: S('concrete'), sidewalk: S('sidewalk'),
  pavers: S('pavers'), brick: S('pavers'), bricks: S('pavers'), sett: S('pavers_grey'), cobblestone: S('pavers_grey'), paving_stones: S('pavers_grey'), unhewn_cobblestone: S('gravel'),
  gravel: S('gravel'), fine_gravel: S('gravel'), compacted: S('gravel'), pebblestone: S('gravel'), unpaved: S('gravel'), crushed_limestone: S('gravel'),
  dirt: S('dirt'), ground: S('dirt'), earth: S('dirt'), mud: S('dirt'), soil: S('dirt'), clay: S('dirt', 'dirt', 0xffc0a0),
  grass: S('grass'), grass_paver: S('grass'), artificial_turf: S('turf', 'artificial_turf'), turf: S('turf', 'grass'),
  sand: S('sand'), wood: S('wood'), woodchips: S('mulch'), mulch: S('mulch'), bark: S('mulch'),
  tartan: S('track', 'asphalt', 0xc86a58), rubber: S('track', 'asphalt', 0xc86a58), acrylic: S('court', 'asphalt', 0x6a90c0),
  metal: S('metal', 'steel', 0x777777), rock: S('gravel'), stone: S('stone'),
};
export const surf = S;
export function surfaceOf(name: string | undefined, fallback: Surf): Surf {
  if (!name) return fallback;
  return TABLE[name.toLowerCase().split(';')[0]] ?? fallback;
}
