import { SURF, type MassSite, type P3, type Site } from './_api.ts';

export default {
  id: 'osm:way/1355674215',
  keepCorrections: true,
  draw(k: MassSite) {
    if (k.mass.part !== 2 || k.lod === 2) return;
    const P = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.05, z];
    k.m.paint({ s: SURF.concrete, c: 0xb4b0a8 });
    for (let x = -128.6; x < -124.2; x += 1.1) k.m.faceTo([P(x, -1392.6), P(x + 1.1, -1392.6), P(x + 1.1, -1391.4), P(x, -1391.4)], 0, 1, 0);
  },
} satisfies Site;
