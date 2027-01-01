
export const HF = { scan: 160, kept: 161, atlas: 162, cloth: 163, sign: 164, deep: 165 };

export const DETAIL = [['stucco', 1.5], ['stone', 1.6], ['paint', 1.2], ['metal', 0.6], ['wood', 1.2], ['cloth', 0.6], ['brick', 1.083], ['weather', 11]];
export const D = Object.fromEntries(DETAIL.map(([n], i) => [n, i]));
export const DSIZE = 512;

export const ROW = 6;

export const BIT = { mortar: 1, fit: 2, shade: 4, regions: 8, overlay: 32, clean: 256, cream: 512 };

export const SUN = [-0.715, 0.496, 0.493];
export const FACINGS = [[-1, 0, 0], [0, 0, 1]];
export const HORIZON = { k: 1, soft: 0.25 };

export const LOOK = {
  generic: ['paint', 0.3, 0.3, 0.4, 0.4, 0.97, 0.6],
  brick: ['stone', 0.5, 0.5, 1.0, 0.5, 0.97, 0.8],
  mortar: ['stone', 0.5, 0.5, 0.8, 0.4, 0.97, 0.9],
  limestone: ['stone', 0.8, 0.8, 1.0, 0.5, 0.97, 0.78],
  stone: ['stone', 0.8, 0.8, 1.0, 0.5, 0.97, 0.76],
  polished: ['stone', 0.4, 0.12, 0.3, 0.5, 0.97, 0.22],
  concrete: ['stone', 1.0, 0.9, 1.0, 0.5, 0.97, 0.82],
  stucco: ['stucco', 0.5, 0.8, 0.6, 0.4, 0.97, 0.88],
  paint: ['paint', 0.35, 0.5, 0.5, 0.8, 0.97, 0.56],
  enamel: ['paint', 0.25, 0.45, 0.3, 0.8, 0.97, 0.36],
  steel: ['metal', 0.5, 0.5, 0.4, 1.0, 0.97, 0.38],
  aluminium: ['metal', 0.5, 0.5, 0.4, 1.0, 0.97, 0.4],
  anodised: ['metal', 0.5, 0.5, 0.4, 1.0, 0.97, 0.42],
  brass: ['metal', 0.5, 0.5, 0.4, 1.0, 0.97, 0.36],
  iron: ['metal', 0.6, 0.6, 0.6, 0.9, 0.97, 0.58],
  wood: ['wood', 0.9, 0.8, 0.6, 0.7, 0.97, 0.66],
  plastic: ['paint', 0.3, 0.3, 0.4, 0.6, 0.97, 0.45],
  rubber: ['paint', 0.3, 0.4, 0.4, 0.4, 0.97, 0.8],
  cloth: ['cloth', 0.4, 0.45, 0.2, 0.3, 0.97, 0.92],
  tile: ['paint', 0.3, 0.4, 0.4, 0.7, 0.97, 0.26],
  roof: ['stone', 0.8, 0.8, 0.8, 0.5, 0.97, 0.85],
  soil: ['stone', 0.8, 0.8, 0.3, 0.4, 0.97, 0.92],
  siding: ['wood', 0.5, 0.5, 0.8, 0.6, 0.97, 0.58],
  panel: ['paint', 0.3, 0.5, 0.5, 0.8, 0.97, 0.42],
  rust: ['stone', 0.8, 0.8, 0.5, 0.6, 0.97, 0.88],
  sign: ['paint', 0.1, 0.15, 0.1, 0.3, 0.97, 0.42],
  sidewalk: ['stone', 0.8, 0.8, 0.6, 0.5, 0.97, 0.82],
};
