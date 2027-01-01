export const STRIDE = 20;
export const LIFE = 60;
export const FRONT = 0.3, BACK = 0.4;

export interface Mark {
  x: number; y: number; z: number;
  nx: number; nz: number;
  hl: number; hh: number;
  kind: number;
  paint: readonly number[];
  bare: readonly number[];
  alpha: number;
  from: number; a0: number; a1: number;
  harm: number;
}

export class Marks {
  readonly cap: number;
  readonly data: Float32Array;
  count = 0;
  version = 0;
  until = -1;
  private head = 0;

  constructor(cap: number) { this.cap = cap; this.data = new Float32Array(cap * STRIDE); }

  add(m: Mark, now: number) {
    const i = this.head, o = i * STRIDE, d = this.data;
    this.head = (i + 1) % this.cap;
    this.count = Math.max(this.count, i + 1);
    d[o] = m.x; d[o + 1] = m.y; d[o + 2] = m.z; d[o + 3] = m.hl;
    d[o + 4] = m.nx; d[o + 5] = m.nz; d[o + 6] = m.hh; d[o + 7] = m.kind;
    d[o + 8] = m.paint[0]; d[o + 9] = m.paint[1]; d[o + 10] = m.paint[2]; d[o + 11] = m.alpha;
    d[o + 12] = now; d[o + 13] = m.from; d[o + 14] = m.a0; d[o + 15] = m.a1;
    d[o + 16] = m.bare[0]; d[o + 17] = m.bare[1]; d[o + 18] = m.bare[2]; d[o + 19] = m.harm;
    this.until = now + LIFE;
    this.version++;
    return i;
  }

  join(i: number, born: number, right: boolean) {
    const o = i * STRIDE;
    if (i < 0 || i >= this.count || this.data[o + 12] !== Math.fround(born)) return;
    this.data[o + (right ? 15 : 14)] = 1;
    this.version++;
  }

  live(now: number) {
    let n = 0;
    for (let i = 0; i < this.count; i++) if (now - this.data[i * STRIDE + 12] < LIFE) n++;
    return n;
  }

  clear() { this.count = this.head = 0; this.until = -1; this.version++; }
}
