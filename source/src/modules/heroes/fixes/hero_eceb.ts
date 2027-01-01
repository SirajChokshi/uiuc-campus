import type { HeroFix } from '../fix.ts';
import { Faces, coursed, linear, meshesOf, move, onLevel, resurface } from './_north.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T08:52:57Z'],
  sharp: /^window_shr_windows_modern/,
  model: onLevel(1, async (scene) => {
    const clay = meshesOf(scene, /^rainscreen_clay$/);
    if (clay.length) resurface(clay, await coursed('north_clay', [0.695, 0.695, 0.698], { rows: 9, per: 2, bond: 0, joint: 1.2, dark: 0.6, vary: 0.05, grain: 0.04, roughness: 0.7, relief: 0.6 }), 2, 2);
    const plaza = new Faces();
    move(meshesOf(scene, /^shr_sc_concrete_smooth/), plaza, 1.6, (f) => f.n[1] > 0.9 && f.c[0] > 42.5 && Math.abs(f.c[2]) < 11 && f.c[1] < 1 && f.col[0] > 0.6 && f.col[1] < f.col[0] * 0.89, (c) => [c[0] / 0.67, c[1] / 0.58, c[2] / 0.51]);
    if (!plaza.empty) plaza.addTo(scene, await coursed('north_plaza', linear(0x6e6662), { rows: 16, per: 8, joint: 1.3, dark: 0.6, vary: 0.1, grain: 0.08 }));
  }),
};
export default fix;
