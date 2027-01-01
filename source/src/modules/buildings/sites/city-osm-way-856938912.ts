import { SURF, type P3, type Site } from './_api.ts';

export default {
  id: 'osm:way/856938912',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0 || k.lod === 2) return;
    const b = k.mass.box, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, R = (b.maxX - b.minX) / 2, r = k.detail.roof;
    k.m.paint({ s: SURF.metal, c: 0x7d6e66 }).cyl(cx, r.top - 0.45, cz, 0.8, 0.75, 0.6, 12);
    if (k.lod > 0) return;
    const ux = -0.6, uz = 0.8;
    const P = (d: number, y: number, s: number): P3 => [cx + ux * d - uz * s, y, cz + uz * d + ux * s];
    const Y = (d: number) => r.eave + (r.top - r.eave) * (1 - d / R) + 0.2;
    k.m.paint({ s: SURF.metal, c: 0x5e5c58 });
    for (const s of [-0.22, 0.22]) {
      k.m.beam(P(R + 0.18, k.mass.y0 + 1.5, s), P(R + 0.18, r.eave + 0.2, s), 0.04);
      k.m.beam(P(R + 0.18, r.eave + 0.2, s), P(0.9, Y(0.9), s), 0.04);
    }
    for (let y = k.mass.y0 + 1.7; y < r.eave; y += 0.35) k.m.beam(P(R + 0.18, y, -0.22), P(R + 0.18, y, 0.22), 0.03);
    for (let d = R - 0.2; d > 1; d -= 0.4) k.m.beam(P(d, Y(d), -0.22), P(d, Y(d), 0.22), 0.03);
  },
} satisfies Site;
