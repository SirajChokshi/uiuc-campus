import { SURF, type MassSite, type P3, type Site } from './_api.ts';

const WALK = -1511.7;

export default {
  id: 'osm:way/1364685126',
  keepCorrections: true,
  draw(k: MassSite) {
    if (k.lod === 2 || k.mass.part !== 1) return;
    const P = (x: number, z: number, lift = 0.06): P3 => [x, k.groundY(x, z) + lift, z];
    const quad = (x0: number, z0: number, x1: number, z1: number, l0 = 0.06, l1 = 0.06) =>
      k.m.faceTo([P(x0, z0, l0), P(x1, z0, l0), P(x1, z1, l1), P(x0, z1, l1)], 0, 1, 0);
    k.m.paint({ s: SURF.concrete, c: 0xb4b0a8 });
    const end = WALK + 1.3, n = k.lod ? 1 : 5;
    for (let i = 0; i < n; i++) quad(-542, -1503.4 + ((end + 1503.4) * i) / n, -536, -1503.4 + ((end + 1503.4) * (i + 1)) / n);
    quad(-542, end, -536, WALK + 0.4, 0.06, -0.02);
    quad(-544.6, -1503.0, -543, -1501.4);
    if (k.lod) return;
    for (let i = 0; i < 6; i++) { const x = -545.4 - i * 1.05, z = -1502.6 - i * 0.25; quad(x - 0.3, z - 0.35, x + 0.3, z + 0.35); }
  },
} satisfies Site;
