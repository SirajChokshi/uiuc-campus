import type { HeroFix } from '../fix.ts';
import { Faces, coursed, meshesOf, move, onLevel } from './_north.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T06:45:37Z'],
  sharp: /^(emissive_marquee|terracotta_relief)$/,
  model: onLevel(1, async (scene) => {
    const wall = new Faces();
    move(meshesOf(scene, /^terracotta_ashlar$/), wall, 3.2, () => true);
    if (!wall.empty) wall.addTo(scene, await coursed('north_terracotta', [0.56, 0.405, 0.24], { rows: 8, per: 4, joint: 0.9, dark: 0.72, vary: 0.06, grain: 0.06, relief: 0.5 }));
  }),
};
export default fix;
