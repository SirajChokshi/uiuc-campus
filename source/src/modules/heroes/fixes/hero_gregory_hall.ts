import type { HeroFix } from '../fix.ts';
import { guard, rails, shadeWhere, sprout, stairs, tint, type Rail, type Tri } from './_quads.ts';

const PARTS = /^painted_parts$/;
const shrub = (t: Tri) => t.g > t.r * 1.3 && t.g > t.b * 1.2 && t.y < 5;
const stepStone = (t: Tri) => t.y < 3 && Math.abs(t.r - 0.3) < 0.03 && Math.abs(t.r - t.b) < 0.03;

const RAILS: Rail[] = [
  ...[7.72, 11.48].map((z): Rail => ({ from: [-38.48, 1.6, z], to: [-35.9, 2.74, z], posts: 14, drop: 1.05, lower: 0.78, thick: 0.03 })),
  { from: [-38.55, 1.52, 9.6], to: [-35.9, 2.75, 9.6], posts: 2, drop: 1.05 },
];

const REPAIRED = '2026-12-29T10:36:45Z';

const fix: HeroFix = {
  revisions: ['2026-12-29T08:08:18Z', REPAIRED],
  model: guard((scene, at) => {
    if (at.level !== 1) return;
    scene.updateMatrixWorld(true);
    tint(scene, /^shr_sc_brick_flemish__c885841$/, [0.93, 0.93, 0.94]);
    stairs(scene, PARTS, (t) => stepStone(t) && t.ny > 0.6 && t.ny < 0.97, 0.155, at.revision === REPAIRED ? 0.55 : 0.8);
    shadeWhere(scene, PARTS, (t) => t.y < 3 && t.r > 0.2 && t.r < 0.33 && Math.abs(t.r - t.b) < 0.03, [0.85, 0.86, 0.86]);
    rails(scene, PARTS, RAILS, [0.035, 0.035, 0.035]);
    sprout(scene, PARTS, [0.038, 0.062, 0.016], shrub, 0.7);
  }),
};
export default fix;
