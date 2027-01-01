import type { Model, P3, Site } from './_api.ts';

const KEEP = [[1197.5, 1199.25], [1201.75, 1203.0], [1207.0, 1208.5]];

function arrange(_: unknown, model: Model) {
  const R = model.detail?.[model.masses.findIndex((q) => q.part === 0)]?.roof;
  if (!R) return;
  R.eaves = R.eaves.flatMap((v) => {
    if (v.rake || v.q[0][2] < 599) return [v];
    return KEEP.map(([a, b]) => ({ ...v, q: v.q.map((p, i): P3 => [i === 0 || i === 3 ? a : b, p[1], p[2]]) as typeof v.q }));
  });
}

export default { id: 'osm:way/897350641', keepCorrections: true, arrange } satisfies Site;
