

export const CROP3 = {
  c2Back: 1.0,
};

export const FITS = {
  shrub: { c2Gain: 1.48 },
  field: { c2Gain: 1.36, c2Back: 0.7 },
};

const TILES = 8;

export function fieldBaked(L) {
  const models = L?.models ?? [], byName = new Map(models.map((m) => [m?.name, m]));
  for (const b of models) {
    if (typeof b?.name !== 'string' || !b.name.endsWith(':block') || !b.levels?.length) continue;
    const t = byName.get(b.name.slice(0, -6)), far = b.levels.at(-1);
    if (!(far?.clusters > 0)) continue;
    const one = t?.levels?.at(-1);
    if (one?.clusters > 0 && one.tris > 0) return far.clusters < one.clusters * Math.round(far.tris / one.tris);
    return far.clusters < TILES;
  }
  return false;
}

export function cropFit(app, Q) {
  if (Q.get('wcrop3') === '0') return {};
  return FITS[fieldBaked(app.layers?.find((l) => l.name === 'u-trees')) ? 'field' : 'shrub'];
}
