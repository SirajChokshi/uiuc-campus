import type { HeroFix } from '../fix.ts';
import { deepen, dress, guard, materialsOf, repaint, shadeWhere, tint, type Tri } from './_quads.ts';

const BRICK = /^shr_brick_flemish__c845745$/, STONE = /^shr_hdtrim__cbfb5a2$/;
const copper = (t: Tri) => t.g > t.r * 1.5 && t.b > t.g * 0.75 && t.g > t.b * 0.9;
const forecourt = (t: Tri) => t.ny > 0.9 && t.y < 0.2 && t.r > 0.8 && t.x > 30;
const entrance = (t: Tri) => t.x > 32 && t.x < 35.5 && t.z > -5.6 && t.z < 4.6 && t.y < 1.1 && t.ny > -0.5;

const fix: HeroFix = {
  revisions: ['2026-12-29T10:35:30Z'],
  sharp: /^terracotta_far$/,
  model: guard(async (scene, at) => {
    if (at.level !== 1) return;
    scene.updateMatrixWorld(true);
    shadeWhere(scene, STONE, copper, [0.9, 0.66, 0.68]);
    dress(scene, STONE, 'sidewalk', [0.28, 0.265, 0.235], forecourt);
    shadeWhere(scene, STONE, entrance, [0.66, 0.68, 0.7]);
    tint(scene, BRICK, [1, 1.08, 1.1]);
    await repaint(materialsOf(scene, BRICK), (px) => deepen(px, 1.7));
  }),
};
export default fix;
