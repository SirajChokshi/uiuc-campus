import type { HeroFix } from '../fix.ts';
import { dress, midDetail, near } from './_west.ts';

const stone = near(0xc4b9a6, 0.02), zinc = near(0x797c7e, 0.05);

const fix: HeroFix = {
  revisions: ['2026-12-29T06:51:32Z', '2026-12-29T07:44:42Z'],
  sharp: /^(window|emissive)_atrium$/,
  model(scene, at) {
    if (!midDetail(at)) return;
    dress(scene, [
      { from: /^far_surfaces$/, pick: (f) => Math.abs(f.ny) < 0.3 && stone(f), lib: 'limestone', tone: 0xb6ac99, keep: 1, scale: [1.2, 2] },
      { from: /^far_surfaces$/, pick: (f) => Math.abs(f.ny) < 0.3 && zinc(f), lib: 'composite_panel', tone: 0x6e6f71, keep: 2.4, scale: [1.3, 0.67] },
    ]);
  },
};
export default fix;
