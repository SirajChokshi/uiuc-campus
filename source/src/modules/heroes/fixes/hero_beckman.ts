import type { HeroFix } from '../fix.ts';
import { Faces, coursed, materialsOf, meshesOf, move, onLevel, panels, strip } from './_north.ts';

const TINT: Record<string, [number, number, number]> = {
  '2026-12-29T07:01:55Z': [0.36, 0.55, 0.5],
  '2026-12-29T09:11:54Z': [0.55, 0.74, 0.67],
};

const stonework = onLevel(1, async (scene) => {
  const stone = meshesOf(scene, /^shr_sc_stone_trim/), joints = new Faces();
  if (!stone.length) return;
  for (const { c, n, w, h, col } of panels(stone, (w, h, f) => w > 1 && f.col[0] > 0.9 && f.col[1] > 0.9 && f.c[1] < 8 && (h > 0.5 ? [0.68, 2.04] : f.c[2] > 15 && f.c[1] < 6 ? [0.2] : []).some((k) => Math.abs(h - k) < 0.012))) {
    const count = Math.round(w / (Math.abs(h - 0.68) < 0.02 ? 0.72 : 1.2));
    for (let i = 1; i < count; i++) {
      const d = (i / count - 0.5) * w;
      strip(joints, [c[0] + n[2] * d, c[1], c[2] - n[0] * d], n, 0.02, h, [col[0] * 0.6, col[1] * 0.6, col[2] * 0.6]);
    }
  }
  const slabs = new Faces();
  move(stone, slabs, 2.44, (f) => f.n[1] > 0.9 && f.c[1] < 0.6 && f.col[0] > 0.79 && f.col[0] < 0.84 && f.col[2] > f.col[0] * 1.15, () => [1, 1, 1]);
  joints.addTo(scene, stone[0].material);
  if (!slabs.empty) slabs.addTo(scene, await coursed('north_granite', [0.31, 0.28, 0.26], { rows: 4, per: 4, joint: 1, dark: 0.6, vary: 0.05, grain: 0.1, relief: 0.5 }));
});

const fix: HeroFix = {
  revisions: Object.keys(TINT),
  sharp: /^(emissive_wash_sheet|emissive_lit_masonry|window_curtainwall)$/,
  model(scene, at) {
    if (at.level !== 1) return;
    const t = TINT[String(at.revision)] ?? TINT['2026-12-29T07:01:55Z'];
    for (const m of materialsOf(scene, /^window_curtainwall$/)) m.color.setRGB(...t);
    if (at.revision === '2026-12-29T09:11:54Z') return stonework(scene, at);
  },
};
export default fix;
