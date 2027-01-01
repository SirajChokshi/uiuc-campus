import type { Line } from '../util.ts';
import { Boxes, type Cells } from './cells.ts';

export class Segs<T extends { line: Line }> {
  readonly cells: Cells;
  readonly of: Int32Array;
  readonly i: Int32Array;
  readonly g: Float64Array;

  constructor(owners: T[], size: number, keep?: (o: T) => boolean) {
    let n = 0;
    for (const o of owners) if (!keep || keep(o)) n += o.line.n - 1;
    this.of = new Int32Array(n); this.i = new Int32Array(n);
    const g = (this.g = new Float64Array(n * 4)), boxes = new Boxes(n);
    for (let w = 0; w < owners.length; w++) {
      const o = owners[w];
      if (keep && !keep(o)) continue;
      const p = o.line.p;
      for (let i = 0; i < o.line.n - 1; i++) {
        const ax = p[i * 2], az = p[i * 2 + 1], bx = p[i * 2 + 2], bz = p[i * 2 + 3], k = boxes.seg(ax, az, bx, bz);
        this.of[k] = w; this.i[k] = i;
        g[k * 4] = ax; g[k * 4 + 1] = az; g[k * 4 + 2] = bx; g[k * 4 + 3] = bz;
      }
    }
    this.cells = boxes.cells(size);
  }
}

export class Gather {
  found = new Int32Array(256);
  private cells: Cells;
  private seen: Int32Array;
  private stamp = 0;
  constructor(segs: Segs<{ line: Line }>) { this.cells = segs.cells; this.seen = new Int32Array(segs.of.length); }
  near(x: number, z: number, r: number) {
    const c = this.cells, s = c.size, stamp = ++this.stamp;
    let n = 0;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++)
      for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
        const q = c.slot(i, j);
        if (q < 0) continue;
        const a = c.start[q], b = c.start[q + 1];
        if (n + b - a > this.found.length) { const f = new Int32Array((n + b - a) * 2); f.set(this.found); this.found = f; }
        for (let k = a; k < b; k++) { const it = c.items[k]; if (this.seen[it] !== stamp) { this.seen[it] = stamp; this.found[n++] = it; } }
      }
    return n;
  }
}
