import type { HeroFix } from '../fix.ts';
import { dress, midDetail, near, shade } from './_west.ts';

const walk = near(0xa7a39b, 0.015), steps = near(0xa5a097, 0.015);

const fix: HeroFix = {
  revisions: ['2026-12-29T07:30:14Z'],
  sharp: /^window_shr_windows_campus$/,
  model(scene, at) {
    if (!midDetail(at)) return;
    dress(scene, [{ from: /^painted$/, pick: (f) => f.ny > 0.9 && f.hi < 1.5 && walk(f), lib: 'sidewalk', tone: 0xa39f98 }]);
    shade(scene, /^painted$/, (f) => (Math.abs(f.ny) < 0.3 && f.lo > -1 && f.hi < 1.1 && f.area > 0.5 && steps(f) ? 0.55 : undefined));
  },
};
export default fix;
