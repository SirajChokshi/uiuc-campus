import { yawForward } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { BUS_HALF_WIDTH, type Path } from '../path.ts';

const CELL = 16;
const SPARE = 0.1;
const cell = (i: number, j: number) => (i + 4096) * 8192 + j + 4096;

export class BusLanes {
  private paths: Path[];
  private cells: Map<number, number[]> | null = null;
  constructor(lines: readonly { path: Path }[]) { this.paths = [...new Set(lines.map((l) => l.path))]; }

  private index() {
    if (this.cells) return this.cells;
    const cells = (this.cells = new Map<number, number[]>());
    this.paths.forEach((p, n) => {
      for (let i = 0; i + 1 < p.xs.length; i++) {
        if (p.ss[i + 1] - p.ss[i] < 1e-3 || (p.decks.length && p.onDeck(p.ss[i]))) continue;
        const k = cell(Math.floor(p.xs[i] / CELL), Math.floor(p.zs[i] / CELL)), c = cells.get(k);
        if (c) c.push(n, i); else cells.set(k, [n, i]);
      }
    });
    return cells;
  }

  blocks(v: Pick<Vehicle, 'position' | 'yaw' | 'size'>) {
    const cells = this.index(), { x, z } = v.position, [fx, fz] = yawForward(v.yaw), len = (v.size.z || 4.5) / 2, w = Math.min(1.4, (v.size.x || 1.9) / 2);
    const span = len - w * 0.5, n = Math.max(2, Math.ceil(span / 2)), reach = BUS_HALF_WIDTH + w * 0.75 + SPARE, r = len + reach + 4;
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      const c = cells.get(cell(i, j));
      for (let m = 0; c && m < c.length; m += 2) {
        const p = this.paths[c[m]], a = c[m + 1], ax = p.xs[a], az = p.zs[a];
        if (Math.abs(ax - x) > r || Math.abs(az - z) > r) continue;
        const l = p.ss[a + 1] - p.ss[a], dx = (p.xs[a + 1] - ax) / l, dz = (p.zs[a + 1] - az) / l;
        if (fx * dx + fz * dz < -0.6 && Math.abs((z - az) * dx - (x - ax) * dz) > 1.6) continue;
        for (let k = 0; k <= n; k++) {
          const o = -span + (2 * span * k) / n, rx = x + fx * o - ax, rz = z + fz * o - az, along = rx * dx + rz * dz;
          if (along > -0.5 && along < l + 0.5 && Math.abs(rz * dx - rx * dz) < reach) return true;
        }
      }
    }
    return false;
  }
}
