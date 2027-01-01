import type { HeroFix } from '../fix.ts';
import { dress, midDetail, near, seams } from './_west.ts';

const paving = near(0xdbd6cc, 0.03), flatPaving = near(0xb0aca4, 0.03), panel = near(0xd0cfc9, 0.05), brick = near(0x795545, 0.03);

const fix: HeroFix = {
  revisions: ['2026-12-29T07:05:57Z', '2026-12-29T08:38:01Z', '2026-12-29T10:45:48Z'],
  model(scene, at) {
    if (!midDetail(at)) return;
    dress(scene, [
      { from: /^(shr_sc_stone_trim__cc1c1bd|panel_finish)$/, pick: (f) => f.ny > 0.9 && f.hi < 1 && (paving(f) || flatPaving(f)), lib: 'sidewalk', tone: 0xada9a1 },
      { from: /^panel_finish$/, pick: (f) => Math.abs(f.ny) < 0.3 && brick(f), lib: 'brick_scan_pressed', tone: 0x7d5847 },
    ]);
    seams(scene, { from: /^panel_finish$/, pick: (f) => f.ny < -0.95 && f.y > 9 && f.y < 10.5 && panel(f), pitch: 3.048, phase: [0.66, 0.66], width: 0.04, shade: 0.4 });
  },
};
export default fix;
