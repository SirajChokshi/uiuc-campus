import type { HeroFix } from '../fix.ts';
import { guard, shadeWhere, tint, type Tri } from './_quads.ts';

const trim = (t: Tri) => Math.abs(t.u - 0.967) < 0.01 && Math.abs(t.v - 0.523) < 0.01 && t.r > 0.1 && t.b / t.r < 0.6;

const fix: HeroFix = {
  revisions: ['2026-12-29T07:50:27Z'],
  model: guard((scene, at) => {
    if (at.level !== 1) return;
    tint(scene, /^shr_hdbrick__c8c604c$/, [0.9, 0.9, 0.9]);
    shadeWhere(scene, /^carved_terracotta$/, trim, [0.9, 0.89, 0.88]);
  }),
};
export default fix;
