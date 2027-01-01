import { SURF, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const TRIM: Surf = { s: SURF.plain, c: 0xf4f4f0 };
const PIPE: Surf = { s: SURF.metal, c: 0xa4a6a8 };
const PIPES: [number, number][] = [[553.5, 1972], [556, 1973], [564.5, 1976]];

function trim(k: MassSite) {
  const m = k.m, R = k.detail.roof;
  m.paint(TRIM);
  for (const q of R.eaves) {
    if (q.inner) continue;
    const [a, b, c, d] = q.q, nx = (c[0] + d[0] - a[0] - b[0]) / 2, nz = (c[2] + d[2] - a[2] - b[2]) / 2;
    const P = (p: P3, h: number): P3 => [p[0] + nx * 0.08, p[1] + h, p[2] + nz * 0.08];
    m.faceTo([P(d, 0.03), P(c, 0.03), P(c, -0.24), P(d, -0.24)], nx, 0, nz);
    if (k.lod === 0) m.faceTo([[a[0], a[1] - 0.24, a[2]], [b[0], b[1] - 0.24, b[2]], P(c, -0.24), P(d, -0.24)], 0, -1, 0);
  }
  if (k.lod) return;
  for (const w of k.detail.walls) {
    m.relief(w.e, 0, 0.14, k.mass.foot - 0.3, R.eave, 0.04, true);
    m.relief(w.e, w.e.len - 0.14, w.e.len, k.mass.foot - 0.3, R.eave, 0.04, true);
  }
}

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const south = (k: MassSite) => k.detail.walls.find((w) => w.e.nz > 0.9)?.e;

function extra(k: MassSite, e: Edge) {
  const s = along(e, 558.9, 1988.6), y = k.model.base;
  if (k.lod < 2) k.m.paint({ s: SURF.concrete, c: 0xb5b2aa }).ebox(e, s - 1.0, s + 1.0, y - 0.4, y + 0.08, 0, 1.6, 1);
}

export default {
  id: 'osm:way/1104445079',
  draw(k) {
    const e = south(k);
    if (e) extra(k, e);
    if (k.lod === 2) return;
    trim(k);
    const R = k.detail.roof;
    for (const [x, z] of PIPES) {
      const y = R.heightAt(x, z);
      k.m.paint(PIPE).cyl(x, y - 0.2, z, 0.1, 0.1, 1.0, 6, false);
      if (k.lod === 0) k.m.cyl(x, y + 0.8, z, 0.18, 0.03, 0.12, 6);
    }
  },
} satisfies Site;
