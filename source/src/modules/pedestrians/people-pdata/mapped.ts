import type { Road } from '../../../core/data.ts';
import { segT } from '../util.ts';
import { Boxes, type Cells } from './cells.ts';

const SIZE = 16, GROW = 9;
const PROBE = 25;

export class MappedPaths {
  private g: Float64Array;
  private cells: Cells;

  constructor(paths: readonly Road[], drive: readonly Road[], skip: (r: Road) => boolean) {
    const reach = new Boxes();
    for (const r of drive) {
      if (r.sidewalk === 'none') continue;
      for (let k = 1; k < r.points.length; k++) reach.seg(r.points[k - 1][0], r.points[k - 1][1], r.points[k][0], r.points[k][1], PROBE);
    }
    const wanted = reach.cells(SIZE), boxes = new Boxes(), g: number[] = [];
    for (const r of paths) {
      let skipIt: boolean | undefined;
      for (let k = 1; k < r.points.length; k++) {
        const ax = r.points[k - 1][0], az = r.points[k - 1][1], bx = r.points[k][0], bz = r.points[k][1];
        const i1 = Math.floor((Math.max(ax, bx) + GROW) / SIZE), j0 = Math.floor((Math.min(az, bz) - GROW) / SIZE), j1 = Math.floor((Math.max(az, bz) + GROW) / SIZE);
        let hit = false;
        for (let i = Math.floor((Math.min(ax, bx) - GROW) / SIZE); i <= i1 && !hit; i++) for (let j = j0; j <= j1; j++) if (wanted.slot(i, j) >= 0) { hit = true; break; }
        if (!hit) continue;
        if ((skipIt ??= skip(r))) break;
        boxes.seg(ax, az, bx, bz, GROW);
        g.push(ax, az, bx, bz, Math.hypot(bx - ax, bz - az) || 1);
      }
    }
    this.g = Float64Array.from(g);
    this.cells = boxes.cells(SIZE);
  }

  near(x: number, z: number, dx: number, dz: number, reach: number) {
    const c = this.cells, s = c.at(x, z), g = this.g;
    if (s < 0) return false;
    for (let r = c.start[s]; r < c.start[s + 1]; r++) {
      const k = c.items[r] * 5, ax = g[k], az = g[k + 1], bx = g[k + 2], bz = g[k + 3];
      if (Math.abs(((bx - ax) * dx + (bz - az) * dz) / g[k + 4]) < 0.85) continue;
      const t = segT(x, z, ax, az, bx, bz);
      if (Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z) < reach) return true;
    }
    return false;
  }
}
