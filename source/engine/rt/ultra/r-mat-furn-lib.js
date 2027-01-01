
export const FF = { paint: 168, metal: 169, stone: 170, wood: 171, plastic: 172, mixed: 173 };

export const pack = ({ data = 0, mixed = 0, kept = 0, atlas = 0, slender = 0, cls = 0, mcls = 10, curve = 0, coat = 0, rough = 0, grate = 0 }) =>
  ((data ? 1 : 0) | (mixed ? 2 : 0) | (kept ? 4 : 0) | (atlas || slender ? 8 : 0) | (cls << 4) | (mcls << 9) |
    (Math.round(Math.min(1, Math.max(0, curve)) * 15) << 14) | (Math.round(Math.min(1, coat) * 7) << 18) | (Math.round(Math.min(1, rough) * 15) << 21) | (grate ? 1 << 25 : 0)) >>> 0;

const T = (c, r) => [c, r];
export const TILES = [
  T('paint', 0.8), T('plastic', 0.45), T('enamel', 0.36), T('enamel', 0.28), T('steel', 0.4), T('rubber', 0.85), T('paint', 0.8), T('paint', 0.85),
  T('wood', 0.88), T('wood', 0.88), T('plastic', 0.38), T('enamel', 0.32), T('paint', 0.7), T('brick', 0.85), T('tile', 0.25), T('iron', 0.65),
  T('plastic', 0.55), T('cloth', 0.9), T('generic', 0.9), T('polished', 0.12), T('enamel', 0.38), T('wood', 0.7), T('wood', 0.62), T('wood', 0.78),
  T('wood', 0.85), T('wood', 0.9), T('concrete', 0.82), T('rust', 0.88), T('rust', 0.9), T('steel', 0.45), T('soil', 0.92), T('soil', 0.92),
  T('stone', 0.85), ...Array(12).fill(T('paint', 0.85)), ...Array(3).fill(T('paint', 0.7)), T('sign', 0.4), T('sign', 0.45), T('paint', 0.75), T('rubber', 0.92),
];
export const TILE_NAMES = ['matte', 'plastic', 'paint', 'gloss', 'metal', 'rubber', 'paper', 'newsprint', 'card', 'cardtape', 'wrapper', 'can', 'cup', 'terra', 'glaze', 'iron',
  'grime', 'fabric', 'dark', 'glass', 'slats', 'wood', 'oak', 'timber', 'pole', 'bark', 'concrete', 'corten', 'rust', 'steel', 'soil', 'mulch', 'gravel'];
