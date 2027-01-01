import { DECAL, DSTRIDE, type Decals } from '../decals.ts';

export interface Mark { slot: number; born: number; x: number; y: number; z: number; ux: number; uz: number; long: number; alpha: number; size: number; tint: readonly number[] }

const QUAD = 4 * DSTRIDE;

export class Marks {
  readonly most: number;
  private d: Decals;
  private ring: Mark[];
  private next = 0;
  private c = new Float32Array(12);
  private ground: (x: number, z: number, y: number) => number;
  laid = 0;

  constructor(d: Decals, most: number, ground: (x: number, z: number, y: number) => number) {
    this.d = d; this.most = most; this.ground = ground;
    this.ring = Array.from({ length: most }, () => ({ slot: -1, born: 0, x: 0, y: 0, z: 0, ux: 0, uz: 1, long: 1, alpha: 0, size: 0, tint: DECAL.oil.color }));
  }

  owns(m: Mark) {
    const d = this.d, o = m.slot * QUAD;
    return m.slot >= 0 && m.slot < d.used && d.data[o + 9] === m.born && d.data[o + 11] === DECAL.oil.id;
  }

  lay(x: number, y: number, z: number, ux: number, uz: number, size: number, long: number, alpha: number, tint: readonly number[], now: number, life: number): Mark {
    const m = this.ring[this.next];
    this.next = (this.next + 1) % this.most;
    const reuse = this.owns(m);
    m.x = x; m.y = y; m.z = z; m.ux = ux; m.uz = uz; m.long = long; m.alpha = alpha; m.tint = tint; m.size = size;
    this.corners(m);
    const d = this.d;
    if (!reuse) m.slot = d.quad('oil', this.c, now, alpha, alpha, 0, 1, tint);
    m.born = Math.fround(now);
    d.until = Math.max(d.until, now + life);
    for (let k = 0; k < 4; k++) {
      const o = m.slot * QUAD + k * DSTRIDE;
      d.data[o + 5] = tint[0]; d.data[o + 6] = tint[1]; d.data[o + 7] = tint[2];
      d.data[o + 9] = now; d.data[o + 10] = life;
    }
    this.write(m);
    this.laid++;
    return m;
  }

  spread(m: Mark, size: number, alpha: number) {
    if (!this.owns(m)) return false;
    m.size = size; m.alpha = alpha;
    this.corners(m); this.write(m);
    return true;
  }

  private corners(m: Mark) {
    const c = this.c, hw = m.size / 2, hl = hw * m.long;
    for (let k = 0; k < 4; k++) {
      const s = k & 1 ? 1 : -1, l = k < 2 ? -1 : 1;
      const x = m.x - m.uz * hw * s + m.ux * hl * l, z = m.z + m.ux * hw * s + m.uz * hl * l;
      c[k * 3] = x; c[k * 3 + 1] = this.ground(x, z, m.y); c[k * 3 + 2] = z;
    }
  }

  private write(m: Mark) {
    const d = this.d, a = Math.min(0.95, DECAL.oil.alpha * m.alpha);
    for (let k = 0; k < 4; k++) {
      const o = m.slot * QUAD + k * DSTRIDE;
      d.data[o] = this.c[k * 3]; d.data[o + 1] = this.c[k * 3 + 1]; d.data[o + 2] = this.c[k * 3 + 2]; d.data[o + 8] = a;
    }
    d.lo = Math.min(d.lo, m.slot); d.hi = Math.max(d.hi, m.slot + 1);
  }
}
