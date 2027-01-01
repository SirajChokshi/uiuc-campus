import type { HeroFix } from '../fix.ts';
import { courses, drawn, GONE, scaled, within, linear, materialsOf, move, onLevel, type Onto, type RGB } from './_green.ts';

const LOUVER = linear(0x5f636a);
const near = (a: RGB, b: RGB) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) < 0.006;

const fix: HeroFix = {
  revisions: ['2026-12-29T05:48:24Z'],
  model: onLevel(1, async (scene) => {
    if (materialsOf(scene, /^shr_seam__/).length) {
      const tiles = await drawn('terracotta_tiles', 256, 2.4, 0.6, linear(0x8c5a4f), [0.95, 0.95, 0.95], courses(256, { cols: 4, rows: 4, bond: 0, joint: 0.7, dark: 0.25, vary: 0.05, relief: 0.2 }));
      move(scene, /^shr_seam__/, () => tiles);
    }
    if (materialsOf(scene, /^shr_cast__/).length) {
      const panels = await drawn('cladding_panels', 512, 6, 0.6, [0.58, 0.58, 0.58], [1, 1, 1], courses(512, { cols: 5, rows: 4, bond: 0, joint: 1.5, dark: 0.45, vary: 0.03 }));
      const plain: Onto = { ...panels, uv: () => [0.1, 0.125], color: scaled([0.58 / 0.8, 0.58 / 0.8, 0.58 / 0.8]) };
      move(scene, /^shr_cast__/, (f) => (f.area > 0.5 && Math.abs(f.n.y) < 0.3 && Math.min(f.p[0].y, f.p[1].y, f.p[2].y) > 7.5 ? panels : plain));
    }
    for (const m of materialsOf(scene, /^shr_brick__/)) m.color.multiplyScalar(0.78);
    const louver = await drawn('louvers', 256, 1.2, 0.6, linear(0x63676e), LOUVER, (x, y, o) => {
      if (x < 5) { o[0] = 0.8; o[1] = 2; return; }
      const k = (y % (256 / 12)) / (256 / 12);
      o[0] = k < 0.3 ? 0.5 : 0.8 + 0.15 * k; o[1] = k < 0.3 ? 0 : 1;
    });
    move(scene, /^emissive_signs$/, (f) => {
      if (f.su === 0) return near(f.color, LOUVER) ? louver : null;
      return f.mid.y < 4 && (within(f.uv, [0.34, 0.9, 0.74, 1]) || within(f.uv, [0.56, 0.57, 0.61, 0.9])) ? GONE : null;
    });
  }),
};
export default fix;
