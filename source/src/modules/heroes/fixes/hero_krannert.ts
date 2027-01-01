import type { HeroFix } from '../fix.ts';
import { Faces, meshesOf, onLevel, panels, strip, type V3 } from './_north.ts';

const fix: HeroFix = {
  revisions: ['2026-12-29T07:22:07Z'],
  model: onLevel(1, (scene) => {
    const concrete = meshesOf(scene, /^shr_sc_concrete_smooth/), cuts = new Faces();
    for (const { c, n, w, h, col } of panels(concrete, (w, h, f) => w > 0.74 && w < 0.86 && Math.abs(Math.max(...f.p.map((p) => p[1])) - 4.8) < 0.03 && ((h > 3.2 && h < 3.3) || (h > 4.1 && h < 4.2)))) {
      const ink = col.map((v) => v * 0.5) as V3;
      for (const k of w < 0.8 ? [-0.15, 0.15] : [0]) strip(cuts, [c[0] + n[2] * k * w, c[1], c[2] - n[0] * k * w], n, 0.05, h, ink);
      strip(cuts, [c[0], 2.85, c[2]], n, w, 0.025, ink);
    }
    if (concrete.length) cuts.addTo(scene, concrete[0].material);
  }),
};
export default fix;
