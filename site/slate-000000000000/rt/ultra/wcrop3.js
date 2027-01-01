// Fits wcrop2's crop light to the way the crops were baked. `?wcrop3=0` keeps wcrop2's constants.
// Older bakes light each crop tile as a lone shrub. Bakes made with d-trees-cropfield.mjs keep the game's upward
// normals and openness, which lets more light through, most of all on corn seen against the sun.

export const CROP3 = {
  c2Back: 1.0,    // glow through leaves against the sun
};

/** Constants for each kind of bake. */
export const FITS = {
  shrub: { c2Gain: 1.48 },
  field: { c2Gain: 1.36, c2Back: 0.7 },
};

/** Tiles in a crop block (d-trees-crops.mjs). */
const TILES = 8;

/**
 * Whether crop blocks were built as one field. The older baker copies every cluster of a tile into each place of
 * its block; the newer one merges them.
 */
export function fieldBaked(L) {
  const models = L?.models ?? [], byName = new Map(models.map((m) => [m?.name, m]));
  for (const b of models) {
    if (typeof b?.name !== 'string' || !b.name.endsWith(':block') || !b.levels?.length) continue;
    const t = byName.get(b.name.slice(0, -6)), far = b.levels.at(-1);
    if (!(far?.clusters > 0)) continue;
    const one = t?.levels?.at(-1);
    if (one?.clusters > 0 && one.tris > 0) return far.clusters < one.clusters * Math.round(far.tris / one.tris);
    // Without a lone tile: a merged far level holds fewer clusters than the block has tiles.
    return far.clusters < TILES;
  }
  return false;
}

/** Constants to lay over wcrop2's. */
export function cropFit(app, Q) {
  if (Q.get('wcrop3') === '0') return {};
  return FITS[fieldBaked(app.layers?.find((l) => l.name === 'u-trees')) ? 'field' : 'shrub'];
}
