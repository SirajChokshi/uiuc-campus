import type { TerrainGrid } from '../../../../core/data.ts';
import { RAPIER, type Physics } from '../../../../core/physics.ts';
import { wasFilled } from './hollows.ts';

export function seatGround(ph: Physics, t: TerrainGrid) {
  if (!wasFilled(t)) return ph;
  const h = new Float32Array(t.cols * t.rows);
  for (let c = 0; c < t.cols; c++) for (let r = 0; r < t.rows; r++) h[c * t.rows + r] = t.heights[r * t.cols + c];
  ph.ground.setShape(new RAPIER.Heightfield(t.rows - 1, t.cols - 1, h, { x: (t.cols - 1) * t.cell, y: 1, z: (t.rows - 1) * t.cell }));
  return ph;
}
