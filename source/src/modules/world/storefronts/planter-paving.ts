
import type { Zone } from '../areas.ts';
import { isPlanter } from '../planters.ts';
import { Grid, edgeDist, inRing, lerp } from '../util.ts';

const OVER = 0.012;
const UNDER_CURB = 0.05;

export const inPaving = (z: Zone) => isPlanter(z.a);

export class PavedBeds {
  private grid = new Grid<Zone>(16);
  private held = new Set<Zone>();
  get any() { return this.held.size > 0; }
  has(z: Zone) { return this.held.has(z); }

  settle(zones: readonly Zone[], lift: (x: number, z: number) => number) {
    for (const z of zones) {
      if (!inPaving(z) || z.poly[0].length !== 4) continue;
      const [a, b, c, d] = z.poly[0];
      let top = -1;
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) {
        const u = i / 8, v = j / 8, at = (k: 0 | 1) => lerp(lerp(a[k], b[k], u), lerp(d[k], c[k], u), v);
        top = Math.max(top, lift(at(0), at(1)));
      }
      if (top < 0) continue;
      z.lift = top + OVER;
      this.grid.addB(z, z.b);
      this.held.add(z);
    }
  }
  at(x: number, z: number): Zone | undefined {
    for (const q of this.grid.at(x, z)) {
      if (inRing(q.poly[0], x, z) && edgeDist(q.poly, x, z) > UNDER_CURB) return q;
    }
    return undefined;
  }
}
