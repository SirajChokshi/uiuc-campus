import type { HeroFix } from '../fix.ts';
import { dress, midDetail, type Panels } from './_west.ts';

const stone = (w: number): Panels => ({ size: [w, 0.61], roughness: 0.8, joint: 0.4, upright: 0.2, vary: 0.12 });

const fix: HeroFix = {
  revisions: ['2026-12-29T06:45:24Z'],
  sharp: /^window_shr_windows_modern$/,
  model(scene, at) {
    if (!midDetail(at)) return;
    dress(scene, [
      { from: /^limestone_wymer$/, pick: (f) => f.area > 10, lib: stone(1.22), tone: 0xada491, keep: 4.88 },
      { from: /^limestone_wymer$/, pick: () => true, lib: stone(0.61), tone: 0xada491, keep: 4.88 },
    ]);
  },
};
export default fix;
