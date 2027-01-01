import { claimEntry } from '../realism/mf-craft-entry2.ts';
import { SURF, type Site } from './_api.ts';

const BRICK = { s: SURF.brick2, c: 0x8a5a46 }, CONCRETE = { s: SURF.concrete, c: 0xa8a49b };
const WEST = -1611.8, EAST = -1604.4, STEPS = 1.5;

export default {
  id: 'osm:way/618536006',
  keepCorrections: true,
  arrange(_city, model) {
    const o = model.doors?.find((q) => q.main);
    if (!o) return;
    const e = o.wall.e, s = (x: number) => (x - e.a[0]) * e.tx;
    const a = WEST + 0.27, b = EAST - 0.27, beside = e.a[0] + e.tx * o.s - STEPS / 2 - 0.22;
    const [s0, s1] = [s(WEST), s(EAST)].sort((p, q) => p - q);
    claimEntry(model, o, {
      door: { kind: 'glazed', color: 0x2f3d4c },
      porch: {
        span: [s0, s1], depth: 2.4, height: 2.3, beam: 0.22, roof: 'hip', rise: 0.3,
        post: 'tapered', postW: 0.26, posts: [a, -1610.5, beside, b].map(s), piers: 0.9,
        guard: 'square', cornice: 'board', skirt: 'masonry', skirtSurf: BRICK,
      },
      steps: { width: STEPS, surf: CONCRETE, riserSurf: CONCRETE, rails: 'none', cheeks: { surf: BRICK, cap: CONCRETE, shape: 'slope' } },
      lamps: { kind: 'lantern', sides: 'right', h: 1.8 },
    });
  },
} satisfies Site;
