import { SURF, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xeceae4 };
const GREY: Surf = { s: SURF.plain, c: 0xc9c7c0 };
const UNIT: Surf = { s: SURF.panel, c: 0xa9acad };
const DARK: Surf = { s: SURF.plain, c: 0x2e2c2a };
const LAMP: Surf = { s: SURF.lamp, c: 0xffe2b0 };
const STONE: Surf = { s: SURF.plain, c: 0xd6cdbb };

function unit(k: MassSite, x: number, z: number, w: number, d: number, h: number) {
  const m = k.m, y = k.mass.y1;
  m.paint(UNIT).box(x, y, z, w, h, d);
  if (k.lod === 0) {
    m.paint(DARK).cyl(x, y + h, z, Math.min(w, d) * 0.32, Math.min(w, d) * 0.32, 0.04, 8);
    m.paint({ s: SURF.louver, c: 0x8c8f90 }).box(x, y + 0.2, z, w + 0.02, h * 0.5, d * 0.7, 1, 0, 3);
  }
}

function pack(k: MassSite, e: Edge, s: number, y: number) {
  k.m.paint(DARK).ebox(e, s - 0.22, s + 0.22, y, y + 0.4, 0, 0.28);
  k.m.paint(LAMP).wall(e, s - 0.16, s + 0.16, y + 0.05, y + 0.25, 0, 0, 0.29);
}

export default {
  id: 'osm:way/626446443',
  keepCorrections: true,
  draw(k) {
    const { m, mass, detail } = k, y = mass.y1, upper = mass.part === 0;
    if (upper) {
      for (const [x, z] of [[344.5, 916.5], [346.8, 916.5], [345.5, 914]]) unit(k, x, z, 1.3, 1.1, 0.9);
      if (k.lod < 2) {
        unit(k, 349, 875, 3.2, 1.2, 0.8);
        for (const [x, z] of [[340, 878], [344.5, 886], [340, 889], [340, 895], [342, 919], [341, 864]]) m.paint(GREY).cyl(x, y, z, 0.35, 0.3, 0.7, 8);
      }
    } else {
      for (const z of [884, 887, 891.5, 895, 912.5, 914.5, 916.5, 920, 922.5]) unit(k, 356.3, z, 1.1, 1.3, 0.9);
      if (k.lod < 2) m.paint(GREY).box(357.6, y, 900, 0.4, 0.35, 22);
    }
    if (k.lod === 2) return;
    for (const q of detail.roof.slab?.strips ?? []) {
      const D = detail.roof.slab!.depth, y0 = detail.roof.slab!.y0;
      m.paint(GREY).ebox(q.e, q.s0, q.s1, y0 - 0.14, y0, 0, D * 0.7);
    }
    for (const w of detail.walls) {
      const e = w.e;
      for (const p of w.fit?.panels ?? []) {
        if (!p.win || p.blank) continue;
        const sill = p.base + p.win.sill, c = (p.s0 + p.s1) / 2, hw = (p.n * p.bw) / 2;
        m.paint(STONE).ebox(e, c - hw - 0.1, c + hw + 0.1, sill - 0.14, sill, 0, 0.1);
      }
      if (upper && e.nz > 0.5 && k.lod === 0) {
        const lo = mass.y0 + 4.4;
        m.paint(GREY);
        for (const s of [1.0, 1.5]) m.ebox(e, s - 0.03, s + 0.03, lo, y + 1.0, 0.95, 1.01);
        for (let t = lo + 0.3; t < y + 0.9; t += 0.35) m.wall(e, 1.0, 1.5, t, t + 0.04, 0, 0, 0.99);
      }
      if (!upper && e.nz > 0.5) for (const s of [8.5, 22.6]) pack(k, e, s, y - 1.2);
      if (!upper && e.nx > 0.5) {
        pack(k, e, 4.5, y - 1.3); pack(k, e, 30, y - 1.3);
      }
    }
    if (k.lod === 0) for (const d of k.doors) {
      if (d.leaf !== 'metal' || d.w < 1.6) continue;
      const e = d.wall.e, b = d.ground + d.rise;
      for (const q of [-1, 1]) m.paint(DARK).wall(e, d.s + q * d.w / 4 - 0.18, d.s + q * d.w / 4 + 0.18, b + 1.4, b + 1.85, 0, 0, 0.03);
    }
  },
} satisfies Site;
