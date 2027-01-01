
import type { MeshData } from '../mesh.ts';

export class Lent {
  pos: Float32Array; col: Uint8Array; idx: Uint32Array; base: number;
  private at: number; private n: number;
  private readers = 0;

  constructor(pos: Float32Array, col: Uint8Array, idx: Uint32Array, at: number, n: number, base = 0) {
    this.pos = pos; this.col = col; this.idx = idx; this.at = at; this.n = n; this.base = base;
  }

  moved(pos: Float32Array, col: Uint8Array, at: number, base = 0) { this.pos = pos; this.col = col; this.at = at; this.base = base; }

  end() {
    if (!this.readers) return;
    const { at, n, base } = this;
    this.pos = this.pos.slice(at * 3, (at + n) * 3);
    this.col = this.col.slice((at - base) * 4, (at - base + n) * 4);
    this.idx = this.idx.map((i) => i - at);
    this.at = this.base = 0;
  }

  hold() { this.readers++; return () => { this.readers--; }; }
}

const lent = new WeakMap<object, Lent>();

export function lend(d: MeshData, l: Lent): Lent { lent.set(d, l); return l; }

export const lentOf = (d: MeshData): Lent | undefined => lent.get(d);
