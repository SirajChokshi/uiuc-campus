import type { HeroFix } from '../fix.ts';
import { Faces, coursed, linear, meshesOf, move, onLevel } from './_north.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T07:09:24Z'],
  sharp: /^window_shr_windows_campus$/,
  model: onLevel(1, async (scene) => {
    const walks = new Faces();
    move(meshesOf(scene, /^lib_paint/), walks, 2, (f) => f.c[1] < 0.4 && f.col[0] < 0.5 && f.col[0] > f.col[2] * 1.3, (c) => [c[0] / 0.44, c[1] / 0.38, c[2] / 0.29]);
    if (!walks.empty) walks.addTo(scene, await coursed('north_pavers', linear(0x847a6c), { rows: 20, per: 10, joint: 1.2, dark: 0.6, vary: 0.1, grain: 0.08 }));
  }),
};
export default fix;
