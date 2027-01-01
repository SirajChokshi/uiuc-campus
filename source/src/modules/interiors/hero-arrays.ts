
export type Flat = Float32Array | Float64Array;
export type Indices = Uint16Array | Uint32Array;
export interface Series { a: Float32Array | Float64Array | Uint16Array | Uint8Array | Int16Array; size: 2 | 3; scale?: number }
export interface Shape { p: number; i: number }

export function unpack(s: Series): Flat {
  if (!s.scale) return s.a as Flat;
  const A = s.a, k = s.scale, out = new Float64Array(A.length);
  for (let i = 0; i < A.length; i++) out[i] = Math.max(A[i] / k, -1);
  return out;
}

export class Unpacker {
  private all: Series[]; private ix: Indices[]; private got = new Map<number, Flat>();
  constructor(all: Series[], ix: Indices[]) { this.all = all; this.ix = ix; }
  f(n: number): Flat { let v = this.got.get(n); if (!v) this.got.set(n, (v = unpack(this.all[n]))); return v; }
  i(s: Shape): Indices { return s.i >= 0 ? this.ix[s.i] : sequence(this.f(s.p).length / 3); }
}

const sequence = (n: number) => { const a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i; return a; };
