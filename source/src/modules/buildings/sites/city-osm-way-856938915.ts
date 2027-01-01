import { SURF, type P3, type Site } from './_api.ts';

const SKY = { s: SURF.plain, c: 0xd8d6cc };
const METAL = { s: SURF.metal, c: 0x7a6650 };

export default {
  id: 'osm:way/856938915',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0 || k.lod === 2) return;
    const m = k.m, r = k.detail.roof, b = k.mass.box;
    const zc = (b.minZ + b.maxZ) / 2, half = (b.maxZ - b.minZ) / 2;
    const Y = (z: number, lift: number) => r.eave + (r.top - r.eave) * (1 - Math.abs(z - zc) / half) + lift;
    m.paint(SKY);
    for (const x of [197.2, 205.3, 212.6, 220]) for (const s of [-1, 1]) {
      const z0 = zc + s * 1.6, z1 = zc + s * 4.8, l = k.lod ? 0.1 : 0.05;
      const q: P3[] = [[x - 0.5, Y(z0, l), z0], [x + 0.5, Y(z0, l), z0], [x + 0.5, Y(z1, l), z1], [x - 0.5, Y(z1, l), z1]];
      m.faceTo(q, 0, 1, s * 0.1);
    }
    if (k.lod > 0) return;
    m.paint(METAL);
    for (const w of k.detail.walls) {
      if (Math.abs(w.e.nz) < 0.9) continue;
      m.ebox(w.e, 0, w.e.len, r.eave - 0.2, r.eave - 0.04, 0.12, 0.28);
      for (const s of [0.3, w.e.len / 2, w.e.len - 0.3]) m.relief(w.e, s - 0.06, s + 0.06, k.mass.y0, r.eave - 0.15, 0.12);
    }
    for (const o of k.doors) if (o.main) {
      const y = o.ground + o.h + 0.6;
      m.paint({ s: SURF.metal, c: 0x3a3a3a }).relief(o.wall.e, o.s - 0.2, o.s + 0.2, y, y + 0.3, 0.25);
      m.paint({ s: SURF.lamp, c: 0xfff0d0 }).wall(o.wall.e, o.s - 0.15, o.s + 0.15, y + 0.05, y + 0.25, 0, 0, 0.26);
    }
  },
} satisfies Site;
