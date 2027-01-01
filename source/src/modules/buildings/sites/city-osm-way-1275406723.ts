import { SURF, at, edgeAB, type Site } from './_api.ts';

export default {
  id: 'osm:way/1275406723',
  keepCorrections: true,
  collide(k) {
    if (k.mass.part !== 0) return;
    const e = edgeAB([697.4, 306.2], [722.8, 306.2]), y = k.model.base;
    k.m.ebox(e, 0, 0.4, y - 0.5, y + 2.7, -5, 0); k.m.ebox(e, e.len - 0.4, e.len, y - 0.5, y + 2.7, -5, 0);
    for (let n = 0; n <= 7; n++) { const s = 1.2 + (n * (e.len - 2.4)) / 7; k.m.ebox(e, s - 0.16, s + 0.16, y - 0.5, y + 2.5, 1.35, 1.67); }
  },
  draw(k) {
    if (k.mass.part !== 0) return;
    const m = k.m, y = k.model.base, e = edgeAB([697.4, 306.2], [722.8, 306.2]), L = e.len, D = 1.8;
    const side = k.detail.style.wall, red = { s: SURF.plain, c: 0xa35f55 }, pale = { s: SURF.plain, c: 0xe6dfd0 }, iron = { s: SURF.metal, c: 0x4a4c50 };
    const runs: [number, number][] = [[0, L], [-2.3, -0.2], [L + 0.2, L + 2.1]];
    for (let f = 1; f < 4; f++) {
      const h = y + f * 2.75;
      m.paint(pale).ebox(e, 0, L, h - 0.25, h - 0.12, 0, D - 0.1, 2);
      for (const [a, b] of runs) {
        m.paint(side).ebox(e, a, b, h - 0.25, h + 0.95, D - 0.14, D + (a === 0 ? 0 : 0.04));
        if (k.lod === 2) continue;
        m.paint(iron).ebox(e, a, b, h + 1.25, h + 1.3, D - 0.1, D - 0.05, 1);
        if (k.lod === 0) for (let s = a + 0.1; s < b; s += 1.8) m.ebox(e, s, s + 0.04, h + 0.95, h + 1.25, D - 0.1, D - 0.06, 3);
      }
    }
    m.paint(red).ebox(e, 0, L, y + 10.7, y + 11.05, 0, D + 0.1);
    m.paint(pale).faceTo([at(e, 0, y + 10.68, 0), at(e, L, y + 10.68, 0), at(e, L, y + 10.68, D), at(e, 0, y + 10.68, D)], 0, -1, 0);
    m.paint(k.detail.style.roof).faceTo([at(e, 0, y + 11.06, D + 0.1), at(e, L, y + 11.06, D + 0.1), at(e, L, y + 11.6, -2), at(e, 0, y + 11.6, -2)], 0, 1, 0.3);
    m.paint(side).ebox(e, 0, 0.45, y + 2.5, y + 10.7, D - 0.3, D + 0.06, 3);
    m.ebox(e, L - 0.45, L, y + 2.5, y + 10.7, D - 0.3, D + 0.06, 3);
    m.paint({ s: SURF.concrete, c: 0x8f8c86 }).faceTo([at(e, 0.5, y + 0.12, -5), at(e, L - 0.5, y + 0.12, -5), at(e, L - 0.5, y + 0.12, D + 0.3), at(e, 0.5, y + 0.12, D + 0.3)], 0, 1, 0);
    for (const [a, b] of [[-2.5, 0], [L, L + 2.3]]) m.paint(k.detail.style.roof).faceTo([at(e, a, y + 11.06, D + 0.05), at(e, b, y + 11.06, D + 0.05), at(e, b, y + 11.6, -3.4), at(e, a, y + 11.6, -3.4)], 0, 1, 0.1);
    for (const a of [-2.5, 0, L, L + 2.3]) for (const sg of [-1, 1]) m.faceTo([at(e, a, y + 11, D + 0.05), at(e, a, y + 11.6, -3.4), at(e, a, y + 11, -3.4)], sg, 0, 0);
    m.faceTo([at(e, -2.5, y + 11, -3.4), at(e, 0, y + 11, -3.4), at(e, 0, y + 11.6, -3.4), at(e, -2.5, y + 11.6, -3.4)], 0, 0, -1);
    m.faceTo([at(e, L, y + 11, -3.4), at(e, L + 2.3, y + 11, -3.4), at(e, L + 2.3, y + 11.6, -3.4), at(e, L, y + 11.6, -3.4)], 0, 0, -1);
    m.paint(side).ebox(e, -0.02, 0.4, y - 0.5, y + 2.7, -5.1, 0, 3);
    m.ebox(e, L - 0.4, L + 0.02, y - 0.5, y + 2.7, -5.1, 0, 3);
    m.paint({ s: SURF.concrete, c: 0xa7a49c });
    for (let n = 0; n <= 7; n++) { const s = 1.2 + (n * (L - 2.4)) / 7; m.ebox(e, s - 0.16, s + 0.16, y - 0.5, y + 2.5, D - 0.45, D - 0.13, 3); }
  },
} satisfies Site;
