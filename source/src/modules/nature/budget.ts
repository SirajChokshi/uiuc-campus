
export class Ranked {
  dist: Float32Array;
  id: Int32Array;
  n = 0;
  private keys: Float64Array;
  constructor(cap = 1024) {
    this.dist = new Float32Array(cap); this.id = new Int32Array(cap); this.keys = new Float64Array(cap);
  }
  clear() { this.n = 0; }
  push(d: number, id: number) {
    if (this.n === this.keys.length) {
      const keys = new Float64Array(this.n * 2);
      keys.set(this.keys);
      this.keys = keys; this.dist = new Float32Array(keys.length); this.id = new Int32Array(keys.length);
    }
    this.keys[this.n++] = Math.round(d * 100) * 16777216 + id;
  }
  sort() {
    const k = this.keys.subarray(0, this.n).sort();
    for (let i = 0; i < this.n; i++) {
      const q = Math.floor(k[i] / 16777216);
      this.dist[i] = q / 100;
      this.id[i] = k[i] - q * 16777216;
    }
  }
}

export function reach(list: Ranked, from: number, max: number, budget: number, cost: (id: number) => number) {
  let sum = 0;
  for (let i = 0; i < list.n; i++) {
    const d = list.dist[i];
    if (d > max) break;
    if (d < from) continue;
    sum += cost(list.id[i]);
    if (sum > budget) return Math.max(from, d - 0.01);
  }
  return max;
}

const BINS = 256;

export function thinTo(ratio: Float32Array, n: number, cap: number, hist: Uint32Array = new Uint32Array(BINS)): number {
  if (n <= cap) return Infinity;
  hist.fill(0);
  for (let i = 0; i < n; i++) hist[Math.min(BINS - 1, Math.max(0, Math.floor(((Math.log2(ratio[i]) + 4) / 16) * BINS)))]++;
  let sum = 0;
  for (let b = 0; b < BINS; b++) {
    sum += hist[b];
    if (sum > cap) return 2 ** ((b * 16) / BINS - 4);
  }
  return Infinity;
}

export const CARD = [14, 32] as const;
export const cardSize = (half: number, height: number) => Math.min(CARD[1], Math.max(CARD[0], height + half * 2));
