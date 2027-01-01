import type { HeroFix } from '../fix.ts';
import { guard, shadeWhere, sprout, tint, type Tri } from './_quads.ts';

const PAINT = /^shr_sc_paint__cd8d3c6$/;
const neutral = (t: Tri) => t.b >= t.r - 0.005;
const concrete = (t: Tri) => neutral(t) && t.r > 0.45 && t.r < 0.6;
const greyStone = (t: Tri) => neutral(t) && t.r >= 0.6 && t.r < 0.7;
const stone = (t: Tri) => t.r - t.b > 0.04 && t.r > 0.45 && t.r < 0.8;
const hedge = (t: Tri) => t.g > t.r * 1.3 && t.g > t.b * 1.2 && t.y < 5;

const fix: HeroFix = {
  revisions: ['2026-12-29T06:15:43Z', '2026-12-29T10:14:54Z'],
  model: guard((scene, at) => {
    if (at.level !== 1) return;
    tint(scene, /^shr_brick_flemish__c8a5541$/, [0.82, 0.82, 0.82]);
    if (at.revision === '2026-12-29T06:15:43Z') return;
    scene.updateMatrixWorld(true);
    sprout(scene, PAINT, [0.066, 0.096, 0.028], hedge);
    shadeWhere(scene, PAINT, stone, [0.94, 0.94, 0.94]);
    shadeWhere(scene, PAINT, concrete, [0.82, 0.82, 0.82]);
    shadeWhere(scene, PAINT, greyStone, [0.94, 0.9, 0.77]);
    tint(scene, PAINT, [0.9, 0.9, 0.9]);
  }),
};
export default fix;
