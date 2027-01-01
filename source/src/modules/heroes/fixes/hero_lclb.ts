import type { HeroFix } from '../fix.ts';
import { deepen, dress, guard, materialsOf, repaint, tint } from './_quads.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T02:28:42Z', '2026-12-29T06:46:39Z'],
  model: guard(async (scene, at) => {
    if (at.level !== 1) return;
    await repaint(materialsOf(scene, /^shr_brick__c98644c__w$/), (px) => deepen(px, 1.4));
    if (at.revision !== '2026-12-29T06:46:39Z') return;
    scene.updateMatrixWorld(true);
    tint(scene, /^shr_brick__c825c4f__w$/, [1.08, 1.02, 0.96]);
    dress(scene, /^paint$/, 'mulch', [0.13, 0.08, 0.05], (t) => t.ny > 0.9 && t.y < 2 && t.r > t.b * 2);
    dress(scene, /^shr_concrete__cbdb4a8__c$/, 'gravel', [0.24, 0.215, 0.17], (t) => t.ny > 0.9 && t.y < 1 && t.r - t.b > 0.02, 0.4);
  }),
};
export default fix;
