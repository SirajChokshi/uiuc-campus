import type { Road } from '../../../core/data.ts';
import { dist, segT } from '../util.ts';
import { Boxes, type Cells } from './cells.ts';

export interface RSeg { road: Road; ax: number; az: number; bx: number; bz: number; hw: number; dx: number; dz: number; major: boolean }

export class RoadIndex {
  readonly cells: Cells;
  readonly g: Float64Array;
  private roads: Road[];
  private made: (RSeg | undefined)[] | null = null;
  private major: boolean;

  constructor(roads: readonly Road[], major: boolean, halfOf: (r: Road) => number) {
    this.major = major;
    let most = 0;
    for (const r of roads) most += r.points.length - 1;
    const g = new Float64Array(most * 5), boxes = new Boxes(most), of: Road[] = [];
    for (const road of roads) {
      const hw = halfOf(road), pts = road.points;
      for (let i = 1; i < pts.length; i++) {
        const ax = pts[i - 1][0], az = pts[i - 1][1], bx = pts[i][0], bz = pts[i][1];
        if (dist(bx - ax, bz - az) < 0.05) continue;
        const k = boxes.seg(ax, az, bx, bz, hw + 1) * 5;
        g[k] = ax; g[k + 1] = az; g[k + 2] = bx; g[k + 3] = bz; g[k + 4] = hw;
        of.push(road);
      }
    }
    this.g = of.length === most ? g : g.slice(0, of.length * 5);
    this.roads = of.slice();
    this.cells = boxes.cells(16);
  }

  find(x: number, z: number, margin: number) {
    const c = this.cells, s = c.at(x, z);
    if (s < 0) return -1;
    const g = this.g, items = c.items;
    for (let r = c.start[s], e = c.start[s + 1]; r < e; r++) {
      const k = items[r] * 5, ax = g[k], az = g[k + 1], bx = g[k + 2], bz = g[k + 3];
      const t = segT(x, z, ax, az, bx, bz), dx = ax + (bx - ax) * t - x, dz = az + (bz - az) * t - z, m = g[k + 4] + margin;
      if (dx * dx + dz * dz < m * m) return items[r];
    }
    return -1;
  }

  seg(k: number): RSeg {
    const made = (this.made ??= []);
    let s = made[k];
    if (!s) {
      const g = this.g, ax = g[k * 5], az = g[k * 5 + 1], bx = g[k * 5 + 2], bz = g[k * 5 + 3], l = dist(bx - ax, bz - az);
      made[k] = s = { road: this.roads[k], ax, az, bx, bz, hw: g[k * 5 + 4], dx: (bx - ax) / l, dz: (bz - az) / l, major: this.major };
    }
    return s;
  }
  at(x: number, z: number, margin: number) { const k = this.find(x, z, margin); return k < 0 ? undefined : this.seg(k); }

  release() { this.made = null; }

  touches(x0: number, z0: number, x1: number, z1: number) {
    const c = this.cells, s = c.size, i1 = Math.floor(x1 / s), j1 = Math.floor(z1 / s);
    for (let i = Math.floor(x0 / s); i <= i1; i++)
      for (let j = Math.floor(z0 / s); j <= j1; j++) if (c.slot(i, j) >= 0) return true;
    return false;
  }

  overlaps(x0: number, z0: number, x1: number, z1: number) {
    const c = this.cells, s = c.size, g = this.g, i1 = Math.floor(x1 / s), j1 = Math.floor(z1 / s);
    for (let i = Math.floor(x0 / s); i <= i1; i++)
      for (let j = Math.floor(z0 / s); j <= j1; j++) {
        const q = c.slot(i, j);
        if (q < 0) continue;
        for (let r = c.start[q], e = c.start[q + 1]; r < e; r++) {
          const k = c.items[r] * 5, ax = g[k], az = g[k + 1], bx = g[k + 2], bz = g[k + 3], hw = g[k + 4];
          if (Math.max(ax, bx) + hw + 0.5 > x0 && Math.min(ax, bx) - hw - 0.5 < x1 && Math.max(az, bz) + hw + 0.5 > z0 && Math.min(az, bz) - hw - 0.5 < z1) return true;
        }
      }
    return false;
  }
}
