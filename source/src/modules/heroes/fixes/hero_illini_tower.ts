import type { HeroFix } from '../fix.ts';
import { dress, midDetail } from './_west.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T06:27:48Z'],
  model(scene, at) {
    if (!midDetail(at)) return;
    dress(scene, [
      { from: /^shr_sc_concrete_smooth__ccccccc$/, pick: (f) => f.ny > 0.9 && f.hi < 1 && f.r > 0.4, lib: { size: [2, 2], roughness: 0.75 }, gain: 0.6 },
      { from: /^shr_sc_paint__ce6e6e6$/, pick: (f) => Math.abs(f.ny) < 0.3 && f.hi < 7.5 && f.r > 0.5 && f.r > 2 * f.g, lib: { size: [1.4, 1.3], roughness: 0.75 }, gain: 0.83 },
    ]);
  },
};
export default fix;
