import type { HeroFix } from '../fix.ts';
import { dress, midDetail, near } from './_west.ts';

const paving = near(0xcdcbc3, 0.03), flatPaving = near(0xa3a19b, 0.03), wood = near(0xd2a878, 0.1);

const fix: HeroFix = {
  revisions: ['2026-12-29T07:39:21Z', '2026-12-29T08:38:50Z'],
  sharp: /^window_studio$/,
  model(scene, at) {
    if (!midDetail(at)) return;
    dress(scene, [
      { from: /^(shr_concrete__cc0c0bc|lib_paint__ce6e6e6)$/, pick: (f) => f.ny > 0.9 && f.hi < 2 && (paving(f) || flatPaving(f)), lib: 'concrete_block', tone: 0xa9a59f, scale: [0.5, 0.6] },
      { from: /^lib_paint__ce6e6e6$/, pick: (f) => f.ny < -0.9 && wood(f), lib: 'wood_panel', tone: 0xc89a68, scale: [2.4, 1.2] },
    ]);
  },
};
export default fix;
