import type { XZ } from '../../../core/data.ts';
import { edgeDist, inRing } from '../util.ts';
import type { Cell } from './shape.ts';

export function climbOver(cells: Cell[], pts: XZ[], ys: number[], ring: XZ[], y: number): Set<Cell> {
  const out = new Set<Cell>(), n = pts.length;
  const on = (k: number) => Math.abs(ys[k] - y) < 0.3 && (inRing(ring, pts[k][0], pts[k][1]) || edgeDist([ring], pts[k][0], pts[k][1]) < 0.3);
  for (let k = 0; k < n; k++) {
    if (!on(k)) continue;
    for (const d of [-1, 1]) {
      const run: Cell[] = [];
      let top = ys[k];
      for (let i = k, j = k + d; j >= 0 && j < n && ys[j] > y - 0.3; i = j, j += d) {
        const c = cells[Math.min(i, j)];
        top = Math.max(top, ys[j]);
        if (c.y0 !== c.y1 || c.y0 - y >= 0.3) run.push(c);
      }
      if (top - y > 0.6) for (const c of run) out.add(c);
    }
  }
  return out;
}
