import type { HeroFix } from '../fix.ts';
import { midDetail, shade } from './_west.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T07:05:10Z'],
  model(scene, at) {
    if (!midDetail(at)) return;
    shade(scene, /^shr_hdtrim__cc6bba4$/, (f) => (Math.abs(f.ny) < 0.3 && f.lo > 0 && f.hi < 3 && f.hi - f.lo > 0.13 && f.hi - f.lo < 0.2 ? 0.5 : undefined));
  },
};
export default fix;
