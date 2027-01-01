import type { Street } from '../../layout.ts';
import type { GroundHit, Model } from '../../model.ts';
import { Ramp } from './ramp.ts';
import { RAMP_TAG } from './sites.ts';

interface Soup { x: number; z: number; v: number[]; i: number[] }

export class Raised {
  ramps: Ramp[];

  constructor(M: Model, streets: Street[]) {
    this.ramps = streets.map((st) => (st.ramp = new Ramp(M, st)));
  }

  over(h: GroundHit, x: number, z: number) {
    for (let i = 0; i < this.ramps.length; i++) {
      const R = this.ramps[i];
      if (h.st && h.st !== R.st) continue;
      const y = R.at(x, z);
      if (y > h.y) h.y = y;
    }
    return h;
  }

  soups(): Soup[] {
    const out: Soup[] = [];
    for (const R of this.ramps) for (let i0 = 0; i0 + 1 < R.secs.length; i0 += 12) {
      const v: number[] = [], i: number[] = [], run = R.secs.slice(i0, i0 + 13);
      for (const q of run) for (const p of q.p) v.push(p[0], p[1], p[2]);
      for (let j = 0; j + 1 < run.length; j++) for (let k = 0; k < 3; k++) { const a = j * 4 + k; up(v, i, a, a + 1, a + 5); up(v, i, a, a + 5, a + 4); }
      const c = run[run.length >> 1].p[1];
      out.push({ x: c[0], z: c[2], v, i });
    }
    return out;
  }
}

function up(v: number[], i: number[], a: number, b: number, c: number) {
  const cr = (v[b * 3] - v[a * 3]) * (v[c * 3 + 2] - v[a * 3 + 2]) - (v[b * 3 + 2] - v[a * 3 + 2]) * (v[c * 3] - v[a * 3]);
  if (cr < 0) i.push(a, b, c); else i.push(a, c, b);
}

export function raisedOf(M: Model): Raised | undefined {
  const streets = M.L.streets.filter((st) => st.e.tags[RAMP_TAG] && !st.e.hidden && !st.prof && !st.e.bridge);
  return streets.length ? new Raised(M, streets) : undefined;
}
