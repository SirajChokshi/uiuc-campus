import type { HeroFix } from '../fix.ts';
import { borrowed, courses, drawn, linear, materialsOf, move, onLevel, within } from './_green.ts';

const BRICK = [0, 0, 0.75, 0.75] as const, ASHLAR = [0.75, 0, 1, 0.375] as const, PLAIN = [0.75, 0.375, 1, 0.5] as const;
const portal = (x: number, y: number, z: number) => Math.abs(x - 0.4) < 2.6 && y > 4.8 && y < 7.8 && z > 20.8 && z < 22.6;

const fix: HeroFix = {
  revisions: ['2026-12-29T07:17:00Z'],
  sharp: /^facade_far$/,
  model: onLevel(1, async (scene) => {
    if (!materialsOf(scene, /^facade_far$/).length) return;
    const brick = borrowed('brick_red', linear(0x997157), [0.87, 0.87, 0.87]);
    const stone = await drawn('rusticated_stone', 512, 2.4, 0.85, linear(0xb6afa1), [0.58, 0.53, 0.45], courses(512, { cols: 3, rows: 8, joint: 2, dark: 0.42, vary: 0.07 }));
    move(scene, /^facade_far$/, (f) => {
      if (f.su <= 0) return null;
      if (within(f.uv, BRICK)) return brick;
      if (within(f.uv, ASHLAR)) return stone;
      return within(f.uv, PLAIN) && Math.abs(f.n.y) < 0.3 && portal(f.mid.x, f.mid.y, f.mid.z) ? stone : null;
    });
  }),
};
export default fix;
