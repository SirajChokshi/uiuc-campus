







export const NEVER_LOW = ['r-ao'];

export const PRESETS = {
  high: {
    lod: 1.2, minPx: 1, wind: 0.8,
    tex: 2048, atlas: 2048, gain: 1, aniso: 8,
    geoMB: 400, texMB: 1200, listM: 24,
    shadow: { size: 2048, splits: null, min: 1.25, tail: 0.3 },
    low: [], full: [],
    off: [],
  },
  medium: {
    lod: 1.5, minPx: 1.5, wind: 0.6,
    tex: 512, atlas: 1024, gain: 0.85, aniso: 4,
    geoMB: 340, texMB: 560, listM: 16,
    shadow: { size: 1024, splits: [14, 40, 120, 450], min: 1.5, tail: 0.3 },
    low: ['*'], full: ['r-taa', 'r-post', 'r-night', 'r-leaf-dapple'],
    off: [],
  },
  low: {
    lod: 2, minPx: 2, wind: 0.4,
    tex: 512, atlas: 1024, gain: 0.85, aniso: 2,
    geoMB: 280, texMB: 200, listM: 10,
    lean: { halve: true, pack: true },
    shadow: { size: 1024, splits: [18, 60, 220], min: 2, tail: 0.35 },
    low: ['*'], full: [],
    off: ['ao', 'c-r-wet-refl', 'c-r-daycar-props-all', 'c-r-mat-wall-relief', 'c-r-mat-hero-relief', 'c-r-mat-hero-detail', 'c-shops-grain'],
  },
};
