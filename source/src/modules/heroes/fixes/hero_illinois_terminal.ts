import type { HeroFix } from '../fix.ts';
import { Faces, coursed, meshesOf, move, onLevel } from './_north.ts';

const fix: HeroFix = {
  sharp: /^(emissive_details|window_rooms)$/,
  model: async (scene, at) => {
    if (at.revision !== '2026-12-29T07:39:22Z') return;
    await onLevel(1, async () => {
      const walk = new Faces();
      move(meshesOf(scene, /^shr_sc_stone_trim/), walk, 2.9, (f) => f.n[1] > 0.95 && f.c[1] < 0.8 && f.col[0] > 0.65 && f.col[0] > f.col[2] * 1.05, (c) => [c[0] / 0.75, c[1] / 0.74, c[2] / 0.69]);
      if (!walk.empty) walk.addTo(scene, await coursed('north_sidewalk', [0.35, 0.33, 0.295], { rows: 2, per: 2, bond: 0, joint: 1.2, dark: 0.55, vary: 0.03, grain: 0.1, relief: 0.6 }));
    })(scene, at);
  },
};
export default fix;
