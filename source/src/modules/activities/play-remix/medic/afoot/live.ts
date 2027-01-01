import { footpaths, type Footpaths } from '../../../footpath.ts';
import { dist } from '../../../graph.ts';
import type { Desk, XZ } from '../api.ts';

export class Live {
  private F: Footpaths | null;
  constructor(d: Desk) {
    const F = d.sh ? footpaths(d.sh.s.ctx, d.sh.s.sites) : null;
    this.F = F?.live ? F : null;
  }
  get on() { return !!this.F; }
  open(a: XZ, b: XZ) {
    const F = this.F;
    if (!F) return true;
    const y = F.ground(b[0], b[1]);
    if (F.touches(b[0], b[1], y, 0.6)) return false;
    const n = Math.ceil(dist(a, b) / 6);
    let p = a;
    for (let i = 1; i <= n; i++) {
      const q: XZ = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n];
      if (dist(p, q) > 0.05 && F.sweep(p, q, F.ground(p[0], p[1]) + 0.2, F.ground(q[0], q[1]) + 0.2, 0.3) !== Infinity) return false;
      p = q;
    }
    return true;
  }
}
