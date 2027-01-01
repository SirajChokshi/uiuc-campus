import type { HeroFix } from '../fix.ts';
import { dress, midDetail } from './_west.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T07:32:37Z'],
  sharp: /^(window_mid|paint_crest)$/,
  model(scene, at) {
    if (!midDetail(at)) return;
    dress(scene, [{ from: /^paint_crest$/, pick: (f) => f.ny > 0.9 && f.hi < 1 && f.r > 0.18 && f.b > 0.75 * f.r, lib: { size: [2, 2], roughness: 0.8, joint: 0.5 } }]);
  },
};
export default fix;
