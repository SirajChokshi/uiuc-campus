import type { HeroFix } from '../fix.ts';
import { dress, guard, shadeWhere, tint, type Tri } from './_quads.ts';

const TRIM = /^shr_trim__cc8c8c8$/;
const near = (a: number, b: number) => Math.abs(a - b) < 0.01;
const plaza = (t: Tri) => t.ny > 0.9 && near(t.r, 0.608);
const band = (t: Tri) => plaza(t) && near(t.g, 0.431);

const fix: HeroFix = {
  revisions: ['2026-12-29T06:23:46Z'],
  model: guard((scene, at) => {
    if (at.level !== 1) return;
    scene.updateMatrixWorld(true);
    tint(scene, /^brick_far$/, [0.93, 0.96, 0.97]);
    shadeWhere(scene, TRIM, band, [0.92, 1.09, 1.14]);
    dress(scene, TRIM, 'sidewalk', [0.35, 0.345, 0.32], (t) => t.ny > 0.9 && ((plaza(t) && near(t.g, 0.592)) || (near(t.r, 0.559) && near(t.g, 0.47))), 1.6, [0.608, 0.592, 0.553]);
  }),
};
export default fix;
