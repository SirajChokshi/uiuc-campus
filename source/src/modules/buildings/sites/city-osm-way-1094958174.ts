import { SURF, shade, type Site, type Surf } from './_api.ts';

const TIER = 2.6;
const GAP: Surf = { s: SURF.plain, c: 0x221e1c };

export default {
  id: 'osm:way/1094958174',
  keepCorrections: true,
  draw(k) {
    const { m, lod, mass } = k;
    if (mass.part < 1 || lod === 2) return;
    const b = k.model.base, tiers = Math.round((mass.y1 - b) / TIER);
    for (const w of k.detail.walls) {
      const e = w.e, L = e.len;
      for (const r of w.runs) {
        if (r.s1 - r.s0 < L - 0.2) continue;
        for (let t = 0; t < tiers; t++) {
          const y0 = b + t * TIER, y1 = y0 + TIER;
          if (r.hide > y1 - 1) continue;
          const p = w.fit?.panels.find((q) => q.y0 <= y0 + 1.3 && q.y1 >= y0 + 1.3);
          const c = (p?.wall ?? w.style.wall).c;
          const rim: Surf = { s: SURF.plain, c: shade(c, 0.72) };
          const bar = (s0: number, s1: number, a: number, z: number, o = 0.06) => (lod ? m.wall(e, s0, s1, a, z, 0, 0, o) : m.relief(e, s0, s1, a, z, o, true));
          m.paint(rim);
          bar(0, 0.2, y0, y1); bar(L - 0.2, L, y0, y1);
          if (!lod) { bar(0.2, L - 0.2, y1 - 0.16, y1); bar(0.2, L - 0.2, y0, y0 + 0.16); }
          m.paint(GAP);
          m.wall(e, -0.08, 0.05, y0, y1, 0, 0, 0.08); m.wall(e, L - 0.05, L + 0.08, y0, y1, 0, 0, 0.08);
          if (t > 0) m.wall(e, 0, L, y0 - 0.05, y0 + 0.05, 0, 0, 0.08);
          if (lod) continue;
          m.paint(GAP);
          for (const s of [0, L - 0.24]) for (const y of [y0, y1 - 0.2]) m.wall(e, s + 0.04, s + 0.2, y + 0.04, y + 0.16, 0, 0, 0.09);
          if (L < 3.4) {
            m.wall(e, L / 2 - 0.03, L / 2 + 0.03, y0 + 0.16, y1 - 0.16, 0, 0, 0.03);
            m.paint({ s: SURF.plain, c: 0x8c8880 });
            for (const f of [0.2, 0.38, 0.62, 0.8]) m.wall(e, L * f - 0.025, L * f + 0.025, y0 + 0.16, y1 - 0.16, 0, 0, 0.04);
          } else {
            m.paint({ s: SURF.plain, c: shade(c, 0.84) });
            const n = Math.round((L - 0.4) / 0.6);
            for (let i = 1; i < n; i++) { const s = 0.2 + ((L - 0.4) * i) / n; m.wall(e, s - 0.06, s + 0.06, y0 + 0.16, y1 - 0.16, 0, 0, 0.02); }
          }
        }
      }
    }
  },
} satisfies Site;
