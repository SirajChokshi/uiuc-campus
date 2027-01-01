import { SURF, edgeAB, shade, type Site, type Surf } from './_api.ts';

const CAP: Surf = { s: SURF.dressed, c: 0xb9b3a8 };

export default {
  id: 'osm:way/1435738297',
  keepCorrections: true,
  draw(k) {
    const m = k.m, top = k.top;
    for (const w of k.detail.walls) {
      const e = edgeAB(w.e.a, w.e.b), L = e.len;
      if (w.front) {
        m.paint(CAP).ebox(e, 0, L, top - 0.1, top + 0.06, -0.3, 0.2, k.lod ? 1 : 0);
        if (k.lod === 2) continue;
        const brick = w.style.wall;
        m.paint(brick);
        m.relief(e, 0, L, top - 0.26, top - 0.1, 0.16, k.lod > 0);
        m.relief(e, 0, L, top - 0.4, top - 0.26, 0.11, k.lod > 0);
        if (k.lod > 0) continue;
        const n = Math.round(L / 0.62), step = L / n;
        for (let i = 0; i < n; i++) {
          const s = (i + 0.5) * step;
          for (let j = 0; j < 4; j++) {
            const y = top - 0.4 - j * 0.13, hw = 0.15 - j * 0.022;
            m.relief(e, s - hw, s + hw, y - 0.13, y, 0.1 - j * 0.022);
          }
        }
        continue;
      }
      if (k.lod > 0) continue;
      for (const r of w.runs) if (r.hide < top - 0.5) m.paint({ s: w.style.wall.s, c: shade(w.style.wall.c, 0.85) }).ebox(e, r.s0, r.s1, top - 0.08, top + 0.04, -0.25, 0.04);
    }
  },
} satisfies Site;
