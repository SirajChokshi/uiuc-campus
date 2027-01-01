import type { HeroFix } from '../fix.ts';
import { guard, shadeWhere, tint, type Tri } from './_quads.ts';

const TRIM = /^shr_hdtrim__cc8bba4$/;
const grey = (t: Tri) => t.b - t.r > 0.1;
const frontSteps = (t: Tri) => grey(t) && t.x > 29 && Math.abs(t.z) < 8;

const fix: HeroFix = {
  revisions: ['2026-12-29T06:22:48Z', '2026-12-29T07:18:15Z'],
  model: guard((scene, at) => {
    if (at.level !== 1) return;
    scene.updateMatrixWorld(true);
    tint(scene, /^shr_brick_flemish__c8b5d4e$/, [0.82, 0.85, 0.86]);
    tint(scene, /^shr_sc_brick_flemish__c895e4c$/, [0.86, 0.87, 0.89]);
    shadeWhere(scene, TRIM, frontSteps, [0.69, 0.71, 0.82]);
    shadeWhere(scene, TRIM, (t) => grey(t) && !frontSteps(t), [1.06, 1.06, 1.2]);
    tint(scene, TRIM, [0.9, 0.9, 0.9]);
  }),
};
export default fix;
