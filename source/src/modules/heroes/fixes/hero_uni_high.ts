import type { HeroFix } from '../fix.ts';
import { meshesOf, squeezeUVs } from './_north.ts';

const TURNED = /^(col_[ew]|tazza|urn|pin\d*)_\d+$/;

const fix: HeroFix = {
  revisions: ['2026-12-29T06:36:52Z'],
  sharp: /^window_sash$/,
  model(scene, at) {
    if (at.level !== 1) return;

    for (const m of meshesOf(scene, /^shr_hdashlar/)) if (TURNED.test(m.name)) squeezeUVs(m, [0.08, 0.23, 0.3, 0.37]);
  },
};
export default fix;
