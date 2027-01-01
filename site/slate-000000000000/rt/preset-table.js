// The cheaper presets of the embedded engine. Ultra is the engine as it is and has no row here.
//
// lod        scale on the distances at which levels hand over; above 1 coarser levels come sooner
// minPx      clusters and instances smaller than this many pixels are left out of the view
// wind       share of the reach over which foliage sways
// tex        largest edge of a texture; `atlas` for leaf and sign atlases, which pack many pictures into one
// gain       scale on the texture detail asked for
// aniso      anisotropic filtering
// geoMB, texMB   budgets of resident geometry and textures
// listM      millions of indices reserved up front for draw lists (24 without); readback still grows them
// lean       { halve, pack }: store texture classes from 128 texels up, and compress every texture
// shadow     { size, splits, min, tail }: texels per cascade, metres each cascade in use reaches, scale on the
//            smallest caster, and how much of the last cascade fades out
// low        plugins run in their low tier; '*' for all but those in `full`
// off        switches turned off at load

/** r-ao's low tier flickers and darkens mid-distance roads, so r-ao runs in full or not at all. */
export const NEVER_LOW = ['r-ao'];

export const PRESETS = {
  // Ultra's textures and effects. Most of what High saves comes from the game's smaller frame.
  high: {
    lod: 1.2, minPx: 1, wind: 0.8,
    tex: 2048, atlas: 2048, gain: 1, aniso: 8,
    geoMB: 400, texMB: 1200, listM: 24,
    shadow: { size: 2048, splits: null, min: 1.25, tail: 0.3 },
    low: [], full: [],
    off: [],
  },
  // Fast drives through Campustown want up to about 480 MB of textures at Medium's 1.7 MP.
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
    // r-ao stays loaded and idle: left out, r-shadow would trace contact shadows of its own.
    off: ['ao', 'c-r-wet-refl', 'c-r-daycar-props-all', 'c-r-mat-wall-relief', 'c-r-mat-hero-relief', 'c-r-mat-hero-detail', 'c-shops-grain'],
  },
};
