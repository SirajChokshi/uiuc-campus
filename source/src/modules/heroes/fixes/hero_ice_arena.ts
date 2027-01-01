import type { HeroFix } from '../fix.ts';
import { dress, midDetail, shade } from './_west.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T06:19:31Z', '2026-12-29T07:04:55Z'],
  sharp: /^emissive_hall$/,
  model(scene, at) {
    if (!midDetail(at)) return;
    dress(scene, [{ from: /^paint$/, pick: (f) => f.ny > 0.9 && f.hi < 2 && f.g > f.r * 1.2 && f.g > f.b * 2, lib: 'grass', tone: 0x5d6c3c }]);
    shade(scene, /^shr_sc_stone_trim__cb7ad9b$/, (f) => (f.hi < 2 && f.b > 0.7 * f.r ? (Math.abs(f.ny) < 0.5 ? 0.55 : 0.85) : undefined));
  },
};
export default fix;
