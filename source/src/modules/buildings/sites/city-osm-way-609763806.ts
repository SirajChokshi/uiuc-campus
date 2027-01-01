import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const S = (s: number, c: number): Surf => ({ s, c });
const SLAB = S(SURF.concrete, 0xb5b0a6), TIMBER = S(SURF.wood, 0x7a5c42), PLANK = S(SURF.wood, 0x8f6c4a), STEEL = S(SURF.plain, 0x3c403e);
const X0 = 433.3, X1 = 450.1, Z0 = -1582.8, Z1 = -1575.5;
const POSTS = [433.9, 439.1, 444.3, 449.5], ROWS = [-1582.2, -1576.1];
const TABLES: [number, number][] = [[436.3, -1579.15], [439.9, -1579.15], [443.5, -1579.15], [447.1, -1579.15]];

const floor = (k: MassSite, x: number, z: number) => k.groundY(x, z) + 0.06;

function slab(k: MassSite) {
  const n = k.lod ? 1 : 4, a = X0 - 0.3, b = X1 + 0.3, c = Z0 - 0.3, d = Z1 + 0.3;
  const G = (x: number, z: number, dy = 0): P3 => [x, floor(k, x, z) + dy, z];
  k.m.paint(SLAB);
  for (let i = 0; i < n; i++) {
    const x = a + ((b - a) * i) / n, w = a + ((b - a) * (i + 1)) / n;
    k.m.faceTo([G(x, c), G(w, c), G(w, d), G(x, d)], 0, 1, 0);
    if (k.lod === 2) continue;
    k.m.faceTo([G(x, c), G(w, c), G(w, c, -0.3), G(x, c, -0.3)], 0, 0, -1);
    k.m.faceTo([G(x, d), G(w, d), G(w, d, -0.3), G(x, d, -0.3)], 0, 0, 1);
  }
  if (k.lod === 2) return;
  for (const [x, s] of [[a, -1], [b, 1]]) k.m.faceTo([G(x, c), G(x, d), G(x, d, -0.3), G(x, c, -0.3)], s, 0, 0);
}

function frame(k: MassSite, solid: boolean) {
  const m = k.m, top = k.mass.y0;
  if (!solid) slab(k);
  m.paint(TIMBER);
  for (const x of POSTS) for (const z of ROWS) { const y = floor(k, x, z) - 0.2; m.box(x, y, z, 0.25, top - y, 0.25, 1, 0, 3); }
  if (solid) { for (const [x, z] of TABLES) m.box(x, floor(k, x, z), z, 1.5, 0.76, 1.9); return; }
  if (k.lod === 2) return;
  for (const z of ROWS) m.box((X0 + X1) / 2, top - 0.3, z, X1 - X0 - 0.6, 0.3, 0.2, 1, 0, 2);
  for (const x of POSTS) m.box(x, top - 0.28, (Z0 + Z1) / 2, 0.2, 0.28, Z1 - Z0 - 0.8, 1, 0, 2);
  if (!k.lod) {
    for (const x of [436.5, 441.7, 446.9]) m.box(x, top - 0.16, (Z0 + Z1) / 2, 0.1, 0.16, Z1 - Z0 - 1.2, 1, 0, 2);
    for (const x of POSTS) for (const z of ROWS) {
      for (const d of [-1, 1]) if (x + d > X0 && x + d < X1) m.beam([x, top - 1.0, z], [x + d * 0.75, top - 0.25, z], 0.12);
      m.beam([x, top - 1.0, z], [x, top - 0.25, z + (z < -1579 ? 0.75 : -0.75)], 0.12);
    }
    for (const g of k.detail.roof.walls) {
      const [a, b, c] = g.pts, o = 0.05, Q = (p: P3, dy = 0): P3 => [p[0] + g.e.nx * o, p[1] + dy, p[2] + g.e.nz * o];
      const foot: P3 = [(a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2], mid = (p: P3): P3 => [(p[0] + c[0]) / 2, (p[1] + c[1]) / 2 - 0.1, (p[2] + c[2]) / 2];
      m.beam(Q(foot), Q(c, -0.15), 0.16);
      m.beam(Q(foot, 0.1), Q(mid(a)), 0.13); m.beam(Q(foot, 0.1), Q(mid(b)), 0.13);
    }
  }
  for (const [x, z] of TABLES) {
    const y = floor(k, x, z);
    m.paint(PLANK).box(x, y + 0.7, z, 0.75, 0.06, 1.9, 1, 0, 0);
    for (const d of [-0.62, 0.62]) m.box(x + d, y + 0.42, z, 0.28, 0.05, 1.9);
    if (k.lod) continue;
    m.paint(STEEL);
    for (const d of [-0.65, 0.65]) {
      m.box(x, y, z + d, 0.08, 0.7, 0.08, 1, 0, 3);
      m.box(x, y + 0.36, z + d, 1.4, 0.06, 0.06);
    }
  }
}

export default {
  id: 'osm:way/609763806',
  draw(k: MassSite) { frame(k, false); },
  collide(k: MassSite) { frame(k, true); },
} satisfies Site;
