
export type Texels = Uint8ClampedArray<ArrayBuffer>;

const CELLS = 16384;

function encoder(exact: (v: number) => number): (v: number) => number {
  const first = new Uint8Array(CELLS), next = new Float64Array(CELLS).fill(Infinity);
  for (let c = 0; c < CELLS; c++) {
    let lo = c / CELLS, hi = (c + 1) / CELLS;
    const b = (first[c] = exact(lo));
    if (exact(hi) === b) continue;
    for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (exact(mid) === b) lo = mid; else hi = mid; }
    next[c] = hi;
  }
  return (v) => {
    if (!(v > 0)) return first[0];
    if (v >= 1) return 255;
    const c = (v * CELLS) | 0;
    return v >= next[c] ? first[c] + 1 : first[c];
  };
}

const srgb = (v: number) => 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
let clamped: ((v: number) => number) | undefined;

export function srgbClamped() {
  const one = new Uint8ClampedArray(1);
  return (clamped ??= encoder((v) => { one[0] = srgb(v); return one[0]; }));
}

export class Kept<T> {
  private held = new Map<string, { v: T; bytes: number }>();
  private total = 0;
  private limit: number;
  private size: (v: T) => number;
  constructor(size: (v: T) => number, limit = 24 << 20) { this.size = size; this.limit = limit; }
  get(key: string, make: () => T): T {
    let e = this.held.get(key);
    if (e) this.held.delete(key);
    else { const v = make(); e = { v, bytes: this.size(v) }; this.total += e.bytes; }
    this.held.set(key, e);
    for (const [k, old] of this.held) {
      if (this.total <= this.limit || k === key) break;
      this.held.delete(k); this.total -= old.bytes;
    }
    return e.v;
  }
}
