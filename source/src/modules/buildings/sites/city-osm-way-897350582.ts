import { SURF, at, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WALK: Surf = { s: SURF.concrete, c: 0x8f8b83 };
const JOINT: Surf = { s: SURF.plain, c: 0x77736c };
const END = 610.95;

function draw(k: MassSite) {
  const { m, lod } = k, o = k.doors.find((d) => d.main);
  if (!o || lod === 2) return;
  const [x, , z] = at(o.wall.e, o.s, 0), z0 = z + 1.5, n = lod ? 2 : 6, h = lod ? 0.08 : 0.04, hw = 0.6;
  const Z = (j: number) => z0 + ((END - z0) * j) / n;
  const P = (px: number, pz: number, d = h): P3 => [px, k.groundY(px, pz) + d, pz];
  for (let j = 0; j < n; j++) {
    m.paint(WALK).faceTo([P(x - hw, Z(j)), P(x + hw, Z(j)), P(x + hw, Z(j + 1)), P(x - hw, Z(j + 1))], 0, 1, 0);
    if (lod) continue;
    for (const g of [-1, 1]) m.faceTo([P(x + g * hw, Z(j), -0.3), P(x + g * hw, Z(j + 1), -0.3), P(x + g * hw, Z(j + 1)), P(x + g * hw, Z(j))], g, 0, 0);
    if (j) m.paint(JOINT).faceTo([P(x - hw, Z(j) - 0.02, h + 0.01), P(x + hw, Z(j) - 0.02, h + 0.01), P(x + hw, Z(j) + 0.02, h + 0.01), P(x - hw, Z(j) + 0.02, h + 0.01)], 0, 1, 0);
  }
}

export default { id: 'osm:way/897350582', keepCorrections: true, draw } satisfies Site;
