import type { HeroFix } from '../fix.ts';
import { Decals, Faces, backed, coursed, letter, meshesOf, move, onLevel, panels, strip, type Cell, type V3 } from './_north.ts';

const FACE: V3 = [-0.9879, 0, -0.1553], MID: V3 = [-50.643, 4.43, 32.788], WIDE = 8.72, HIGH = 0.27;
const HALVES: [string, Cell, number, number][] = [['THOMAS M. SIEBEL CENTER', [4, 8, 504, 62], 0, 0.51], ['FOR COMPUTER SCIENCE', [4, 82, 504, 62], 0.53, 0.47]];

const fix: HeroFix = {
  sharp: /^(limestone|window_glazing)$/,
  model: async (scene, at) => {
    if (at.revision !== '2026-12-29T07:17:13Z') return;
    await onLevel(1, async () => {
      const paving = new Faces(), concrete = meshesOf(scene, /^shr_sc_concrete_smooth/), joints = new Faces();
      for (const { c, n, w } of panels(concrete, (w, h, f) => w > 0.2 && w < 0.5 && Math.abs(h - 3.43) < 0.03 && f.c[0] < -53 && f.c[0] > -55)) {
        for (let i = 1; i < 8; i++) strip(joints, [c[0], 1.82 + i * 0.43, c[2]], n, w + 0.01, 0.025, [0.6, 0.6, 0.6]);
      }
      move(concrete, paving, 2, (f) => f.c[1] < 2.5 && f.col[0] > f.col[1] * 1.3, (c) => [c[0] / 0.6, c[1] / 0.37, c[2] / 0.36]);
      if (!paving.empty) paving.addTo(scene, await coursed('north_brick_paving', [0.236, 0.124, 0.094], { rows: 16, per: 6, joint: 1.6, dark: 0.75, vary: 0.12, grain: 0.08, roughness: 0.8 }));
      if (concrete.length) joints.addTo(scene, concrete[0].material);
      if (!backed(meshesOf(scene, /^limestone$/), MID, FACE)) return;
      const name = new Decals(512, 152);
      for (const [, cell, from, share] of HALVES) {
        const d = (from + share / 2 - 0.5) * WIDE;
        name.put(cell, [MID[0] + FACE[2] * d, MID[1], MID[2] - FACE[0] * d], FACE, share * WIDE, HIGH, [0.12, 0.105, 0.085]);
      }
      await name.addTo(scene, 'north_names', (g) => { g.fillStyle = 'rgba(255,255,255,0.75)'; for (const [text, cell] of HALVES) letter(g, text, cell, 500); });
    })(scene, at);
  },
};
export default fix;
