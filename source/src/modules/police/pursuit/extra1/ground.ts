
import type { XZ } from '../../../../core/data.ts';
import { dist, Path, type Obstacles } from '../../nav.ts';

type Map2 = Pick<Obstacles, 'free' | 'crosses' | 'clear'>;
const CELL = 3;
const STEPS: [number, number, number][] = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];

export class Reach {
  readonly at: XZ;
  readonly most: number;
  readonly cells: number[] = [];
  private g: Map2;
  private n: number;
  private far: Float32Array;
  private prev: Int32Array;
  private open: Uint8Array;

  constructor(g: Map2, x: number, z: number, most: number) {
    this.g = g; this.at = [x, z]; this.most = most;
    const half = Math.ceil(most / CELL), n = (this.n = half * 2 + 1), root = half * n + half;
    this.far = new Float32Array(n * n).fill(Infinity);
    this.prev = new Int32Array(n * n).fill(-1);
    this.open = new Uint8Array(n * n);
    this.open[root] = 1; this.far[root] = 0;
    const buckets: number[][] = [[root]];
    const done = new Uint8Array(n * n);
    for (let b = 0; b < buckets.length; b++) {
      const list = buckets[b];
      if (!list) continue;
      for (let q = 0; q < list.length; q++) {
        const c = list[q];
        if (done[c]) continue;
        done[c] = 1; this.cells.push(c);
        const i = c % n, j = (c - i) / n, cx = this.x(c), cz = this.z(c);
        for (const [di, dj, k] of STEPS) {
          const a = i + di, e = j + dj;
          if (a < 0 || e < 0 || a >= n || e >= n) continue;
          const o = e * n + a, d = this.far[c] + k * CELL;
          if (d > most || d >= this.far[o] || !this.isOpen(o)) continue;
          if (di && dj ? !this.isOpen(j * n + a) || !this.isOpen(e * n + i) : g.crosses(cx, cz, this.x(o), this.z(o), false)) continue;
          this.far[o] = d; this.prev[o] = c;
          (buckets[Math.floor(d / CELL)] ??= []).push(o);
        }
      }
    }
  }

  get extent() { return this.far[this.cells[this.cells.length - 1]]; }
  get shut() { return this.extent < this.most - CELL * 2; }

  x(c: number) { return this.at[0] + ((c % this.n) - (this.n >> 1)) * CELL; }
  z(c: number) { return this.at[1] + (Math.floor(c / this.n) - (this.n >> 1)) * CELL; }
  walk(c: number) { return this.far[c]; }
  private isOpen(c: number) {
    if (!this.open[c]) this.open[c] = this.g.free(this.x(c), this.z(c), 0.6, false) ? 1 : 2;
    return this.open[c] === 1;
  }

  near(x: number, z: number, r = 5) {
    const half = this.n >> 1, n = this.n, i = Math.round((x - this.at[0]) / CELL) + half, j = Math.round((z - this.at[1]) / CELL) + half, k = Math.ceil(r / CELL);
    let best = -1, bd = r;
    for (let b = Math.max(0, j - k); b <= Math.min(n - 1, j + k); b++) for (let a = Math.max(0, i - k); a <= Math.min(n - 1, i + k); a++) {
      const c = b * n + a;
      if (this.far[c] === Infinity) continue;
      const d = dist(x, z, this.x(c), this.z(c));
      if (d < bd && !this.g.crosses(x, z, this.x(c), this.z(c), false)) { bd = d; best = c; }
    }
    return best;
  }

  from(x: number, z: number) { const c = this.near(x, z); return c < 0 ? Infinity : this.far[c]; }

  way(x: number, z: number): Path | null {
    const c = this.near(x, z);
    if (c < 0) return null;
    const raw: XZ[] = [[x, z]];
    for (let o = c; o >= 0; o = this.prev[o]) raw.push([this.x(o), this.z(o)]);
    const out: XZ[] = [raw[0]];
    for (let i = 0; i < raw.length - 1;) {
      let j = Math.min(raw.length - 1, i + 40);
      while (j > i + 1 && !this.g.clear(raw[i][0], raw[i][1], raw[j][0], raw[j][1], 0.4)) j = i + Math.max(1, Math.floor((j - i) / 2));
      if (dist(out[out.length - 1][0], out[out.length - 1][1], raw[j][0], raw[j][1]) > 0.2) out.push(raw[j]);
      i = j;
    }
    return out.length > 1 ? new Path(out) : null;
  }
}
