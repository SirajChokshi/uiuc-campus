import { SURF, type P3, type Site } from './_api.ts';

export default {
  id: 'osm:way/856938907',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0 || k.lod === 2) return;
    const r = k.detail.roof, b = k.mass.box, xc = (b.minX + b.maxX) / 2, half = (b.maxX - b.minX) / 2, l = k.lod ? 0.12 : 0.05;
    const P = (d: number, s: number, z: number): P3 => [xc + s * d, r.eave + (r.top - r.eave) * (1 - d / half) + l, z];
    k.m.paint({ s: SURF.plain, c: 0xc4c2ba });
    for (const [z, d0, d1] of [[1732.5, 3.6, 5.4], [1740, 3.6, 5.4], [1749, 0.8, 8.2], [1758, 0.8, 8.2], [1765, 0.8, 8.2]])
      for (const s of [-1, 1]) k.m.faceTo([P(d0, s, z - 0.5), P(d1, s, z - 0.5), P(d1, s, z + 0.5), P(d0, s, z + 0.5)], s * 0.2, 1, 0);
  },
} satisfies Site;
