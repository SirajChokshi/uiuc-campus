import type { HeroFix } from '../fix.ts';
import { Faces, coursed, linear, meshesOf, move, onLevel } from './_north.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T07:19:00Z'],
  sharp: /^(stone_pave_atlas|window_shr_windows_campus)$/,
  model: onLevel(1, async (scene) => {
    const stone = new Faces();
    move(meshesOf(scene, /^stone_pave_atlas$/), stone, 3.64, (f) => f.uv[0] < 0.5);
    if (!stone.empty) stone.addTo(scene, await coursed('north_ashlar', linear(0xc4bcae), { rows: 8, per: 4, joint: 0.8, dark: 0.72, vary: 0.03, grain: 0.08, relief: 0.4 }));
  }),
};
export default fix;
