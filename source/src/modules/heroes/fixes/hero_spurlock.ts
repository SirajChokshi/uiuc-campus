import type { HeroFix } from '../fix.ts';
import { Decals, backed, letter, meshesOf, onLevel, type Cell, type V3 } from './_north.ts';

const WEST: V3 = [-1, 0, 0], INK: V3 = [0.08, 0.07, 0.055];
const LETTERED = ['2026-12-29T07:17:32Z', '2026-12-29T08:21:26Z'];
const LINES: [string, Cell, number, number, number, number, number][] = [
  ['WILLIAM R. AND CLARICE V.', [8, 8, 496, 36], -24.235, 3.623, -0.1, 1.856, 0.13],
  ['SPURLOCK', [8, 56, 496, 78], -24.235, 3.26, -0.1, 1.956, 0.31],
  ['MUSEUM', [8, 146, 416, 78], -24.235, 3.26, 2.122, 3.839, 0.31],
  ['A. R. KNIGHT', [8, 236, 352, 52], -17.485, 3.562, 17.12, 18.58, 0.205],
  ['AUDITORIUM', [8, 300, 362, 52], -17.485, 3.262, 17.1, 18.6, 0.205],
];

const fix: HeroFix = {
  sharp: /^emissive_interior$/,
  model: async (scene, at) => {
    if (!LETTERED.includes(String(at.revision))) return;
    await onLevel(1, async () => {
      const stone = meshesOf(scene, /^shr_sc_stone_trim/), names = new Decals(512, 360);
      for (const [, cell, x, y, z0, z1, h] of LINES) {
        const c: V3 = [x, y, (z0 + z1) / 2];
        if (backed(stone, c, WEST)) names.put(cell, c, WEST, z1 - z0, h, INK);
      }
      await names.addTo(scene, 'north_names', (g) => { for (const [text, cell] of LINES) letter(g, text, cell); });
    })(scene, at);
  },
};
export default fix;
