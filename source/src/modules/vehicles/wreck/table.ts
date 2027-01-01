
import * as TSL from 'three/tsl';
import { MORE_ROWS, SideRow } from '../drive-rollover/row.ts';
import { TEXELS } from './state.ts';

type N = any;
const { float, floor, int, ivec2, max, step, uniform, vec4 } = TSL as N;

export const SLOTS = 96;
const WIDTH = 384, PER_ROW = WIDTH / TEXELS;
const OWN = Math.ceil((SLOTS + 1) / PER_ROW);
export const ROWS = OWN + MORE_ROWS;
const SIZE = TEXELS * 4;

export interface Extra {
  slot: N;
  read(k: number): N;
  rolled?(k: number): N;
}

export class ExtraTable {
  private data = new Float32Array(OWN * WIDTH * 4);
  private n = 0;
  private top = uniform(0);
  private node: N;

  private side: SideRow;

  constructor(node: N) { this.node = node; this.side = new SideRow(node, this.top, OWN); }

  begin() { this.n = 0; }
  take(d: Float32Array) {
    if (this.n >= SLOTS) return 0;
    this.data.set(d, ++this.n * SIZE);
    return this.side.take(this.n, d);
  }
  get used() { return this.n > 0; }
  write(out: Float32Array, row: number) {
    this.top.value = row;
    const rows = Math.ceil((this.n + 1) / PER_ROW);
    out.set(this.data.subarray(0, rows * WIDTH * 4), row * WIDTH * 4);
    return this.side.write(out, row);
  }

  at(slot: N): Extra {
    const s = floor(slot.add(0.5)), r = floor(s.add(0.5).div(PER_ROW)), c = s.sub(r.mul(PER_ROW)).mul(TEXELS).add(0.5), y = int(r.add(this.top).add(0.5));
    return { slot: s, read: (k) => this.node.load(ivec2(int(c.add(k)), y)), rolled: this.side.reader(s) };
  }
}

const above = (v: N): N => floor(v.mul(0.5).add(0.01));
export const slotOf = (flanks: N): N => above(flanks.x);
export const plainFlanks = (f: N): N => vec4(max(f.x.sub(above(f.x).mul(2)), 0), f.y, f.z, f.w);
export const markSlot = (d: Float32Array, slot: number) => { d[20] += 2 * slot; };

export const RIDE = 128;
const rideOf = (s: N): N => step(RIDE - 0.5, s);
export const carSlot = (s: N): N => s.mul(rideOf(s).oneMinus());
export const rideSlot = (s: N): N => s.sub(RIDE).mul(rideOf(s));

export const NO_EXTRA: Extra = { slot: float(0), read: () => vec4(0) };
