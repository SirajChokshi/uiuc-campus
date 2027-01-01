import type { HeroFix } from '../fix.ts';
import { Faces, coursed, meshesOf, move, onLevel } from './_north.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T10:20:30Z'],
  model: onLevel(1, async (scene) => {
    const wall = new Faces();
    move(meshesOf(scene, /^metal_vc$/), wall, 2.44, (f) => Math.abs(f.n[1]) < 0.3 && f.col[0] > 0.335 && f.col[0] < 0.362 && f.col[2] < f.col[0] * 0.9 && f.c[0] < -2.5 && f.c[1] < 5.6);
    if (!wall.empty) wall.addTo(scene, await coursed('north_formwork', [1.1, 1.1, 1.1], { rows: 2, per: 1, bond: 0, joint: 1.5, dark: 0.5, vary: 0.03, grain: 0.08, ties: [4, 2], relief: 0.5 }));
  }),
};
export default fix;
