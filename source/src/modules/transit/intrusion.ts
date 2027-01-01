import { intrusionOf, PROPS, type Rooms } from '../../core/intrusion.ts';

export class Sheltered<S extends { x: number; z: number }> {
  private out = new Set<S>();
  constructor(ctx: object, sites: () => readonly S[], ground: (x: number, z: number) => number, changed: () => void) {
    intrusionOf(ctx).join('stops', (R: Rooms | null) => {
      const next = new Set<S>();
      if (R) for (const s of sites()) {
        const b = R.box;
        if (s.x < b[0] - 3 || s.x > b[3] + 3 || s.z < b[2] - 3 || s.z > b[5] + 3) continue;
        if (R.intrudes(PROPS, s.x, ground(s.x, s.z), s.z, 1.2, 2.5, 1.2)) next.add(s);
      }
      if (next.size !== this.out.size || [...next].some((s) => !this.out.has(s))) { this.out = next; changed(); }
      return next.size;
    });
  }
  has(s: S) { return this.out.size > 0 && this.out.has(s); }
}
