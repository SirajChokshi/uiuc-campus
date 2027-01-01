import { SURF, pt2, type MassSite, type P3, type Site } from './_api.ts';

const WEST = -380.15, EAST = -350.1, SOUTH = -1474.95;
const PAD = 1.5, HALF_PAD = 1.3, HALF_WALK = 0.75;

export default {
  id: 'osm:way/1359071505',
  keepCorrections: true,
  draw(k: MassSite) {
    if (k.lod === 2) return;
    k.m.paint({ s: SURF.concrete, c: 0xb4b0a8 });
    for (const o of k.doors) {
      if (o.main) continue;
      const e = o.wall.e, [x, z] = pt2(e, o.s, 0);
      const reach = e.nz > 0.9 ? SOUTH - z : e.nx > 0 ? EAST - x : x - WEST;
      const P = (s: number, d: number, lift: number): P3 => { const [a, b] = pt2(e, o.s + s, d); return [a, k.groundY(a, b) + lift, b]; };
      const lay = (h: number, d0: number, d1: number, l0: number, l1: number) => {
        const n = k.lod ? 1 : Math.ceil((d1 - d0) / 1.5);
        for (let i = 0; i < n; i++) {
          const a = d0 + ((d1 - d0) * i) / n, b = d0 + ((d1 - d0) * (i + 1)) / n, la = l0 + ((l1 - l0) * i) / n, lb = l0 + ((l1 - l0) * (i + 1)) / n;
          k.m.faceTo([P(-h, a, la), P(h, a, la), P(h, b, lb), P(-h, b, lb)], 0, 1, 0);
        }
      };
      lay(HALF_PAD, 0, PAD, 0.06, 0.06);
      lay(HALF_WALK, PAD, reach - 1.4, 0.06, 0.06);
      lay(HALF_WALK, reach - 1.4, reach - 0.4, 0.06, -0.02);
    }
  },
} satisfies Site;
