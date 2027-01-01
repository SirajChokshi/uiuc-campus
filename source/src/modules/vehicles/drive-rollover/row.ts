

import * as TSL from 'three/tsl';

type N = any;
const { int, ivec2 } = TSL as N;

export const EACH = 3, SIZE = EACH * 4;
const WIDTH = 384;
export const MORE_ROWS = 1;

export const headCode = (x: number, z: number, room: number) => {
  const q = (v: number, lo: number, step: number) => Math.max(0, Math.min(255, Math.round((v - lo) / step)));
  return q(x, -1.28, 0.01) + 256 * q(z, -6.4, 0.05) + 65536 * q(room, 0, 0.002);
};

const beside = new WeakMap<Float32Array, Float32Array>();
export const attach = (data: Float32Array, mine: Float32Array) => { beside.set(data, mine); };
export const attached = (data: Float32Array) => beside.get(data);

export class SideRow {
  readonly data = new Float32Array(WIDTH * 4);
  private node: N;
  private top: N;
  private below: number;

  constructor(node: N, top: N, below: number) { this.node = node; this.top = top; this.below = below; }

  take(slot: number, d: Float32Array) {
    const o = slot * SIZE, m = beside.get(d);
    if (m) this.data.set(m, o); else this.data.fill(0, o, o + SIZE);
    return slot;
  }

  write(out: Float32Array, row: number) {
    out.set(this.data, (row + this.below) * WIDTH * 4);
    return this.below + MORE_ROWS;
  }

  reader(slot: N) {
    const x = slot.mul(EACH).add(0.5), y = int(this.top.add(this.below + 0.5));
    return (k: number): N => this.node.load(ivec2(int(x.add(k)), y));
  }
}
