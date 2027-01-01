import type { HeroFix } from '../fix.ts';
import { cloud, drawn, linear, move, noise, onLevel, overlay } from './_green.ts';

const SIZE = 512, WIDE = 2.25, TALL = 10.89;

const fix: HeroFix = {
  revisions: ['2026-12-29T06:50:11Z', '2026-12-29T10:21:50Z'],
  sharp: /^(surface_atlas|window_glazing)$/,
  model: onLevel(1, async (scene) => {
    const piers = new Map<string, [number, number, number]>();
    move(scene, /^shr_sc_stone_trim__/, (f) => {
      if (f.n.z < 0.99 || f.area < 8) return null;
      const xs = f.p.map((p) => p.x), ys = f.p.map((p) => p.y), x = Math.min(...xs), y = Math.min(...ys);
      if (Math.abs(Math.max(...xs) - x - WIDE) < 0.1 && Math.abs(Math.max(...ys) - y - TALL) < 0.2) piers.set(x.toFixed(1), [x, y, f.mid.z]);
      return null;
    });
    if (!piers.size) return;

    const flutes = await drawn('fluted_stone', SIZE, 1, 0.85, linear(0xb0a89b), [1, 1, 1], (x, y, o) => {
      const m = (x / SIZE) * WIDE, j = y % (SIZE / 2), off = Math.abs(m - WIDE / 2);
      const grain = cloud((x / SIZE) * 12, (y / SIZE) * 12, 12, 2) - 0.5;
      let tone = 0.85 * (1 + 0.1 * grain + 0.04 * (noise(Math.floor(y / (SIZE / 2)), 1) - 0.5)), h = 6;
      if (off > 0.12 && off < 1.0) {
        const d = Math.abs((((off - 0.12) / 0.147) % 1) - 0.5) * 2, dip = Math.max(0, 1 - (d / 0.7) ** 2);
        tone *= 1 - 0.22 * dip; h -= 6 * Math.sqrt(dip);
      }
      if (j < 3) { tone *= 0.75; h -= 3; }
      o[0] = tone; o[1] = h + grain;
    });
    for (const [x, y, z] of piers.values()) overlay(scene, flutes, [x, y + 1.5, z + 0.02], [WIDE, 0, 0], [0, 9.04, 0], [1, 1, 1], [1, 4.5]);
  }),
};
export default fix;
