import type { SurveyGrid } from '../../interiors/api.ts';

export interface Point { x: number; y: number; z: number }

export interface Feel {
  step(from: Point, x: number, z: number): number;
}

export const CELL = 0.6;

export class Mesh {
  readonly feel: Feel;
  readonly half: number;
  readonly n: number;
  readonly ox: number;
  readonly oz: number;
  readonly y0: number;
  readonly ys: Float32Array;
  readonly reach: Uint8Array;
  readonly order: Int32Array;
  count = 0;
  private head = 0;
  private tried: Uint8Array;
  private climb: number;
  cap: number;

  constructor(feel: Feel, at: Point, range = 30, climb = 4, cap = 3600) {
    this.feel = feel; this.half = Math.ceil(range / CELL); this.n = this.half * 2 + 1;
    this.ox = at.x; this.oz = at.z; this.y0 = at.y; this.climb = climb; this.cap = cap;
    const all = this.n * this.n;
    this.ys = new Float32Array(all).fill(NaN);
    this.reach = new Uint8Array(all);
    this.tried = new Uint8Array(all);
    this.order = new Int32Array(Math.min(all, cap + 4));
    const k = this.half * this.n + this.half;
    this.add(k, at.y);
  }

  private add(k: number, y: number) { this.ys[k] = y; this.reach[k] = 1; this.tried[k] = 1; this.order[this.count++] = k; }

  get done() { return this.head >= this.count || this.count >= this.cap; }
  get area() { return this.count * CELL * CELL; }

  x(k: number) { return this.ox + ((k % this.n) - this.half) * CELL; }
  z(k: number) { return this.oz + (Math.floor(k / this.n) - this.half) * CELL; }
  at(k: number): Point { return { x: this.x(k), y: this.ys[k], z: this.z(k) }; }

  grow(budget: number) {
    const n = this.n, from = { x: 0, y: 0, z: 0 };
    while (budget > 0 && !this.done) {
      const k = this.order[this.head++], i = k % n;
      from.x = this.x(k); from.y = this.ys[k]; from.z = this.z(k);
      for (let e = 0; e < 4; e++) {
        const o = e === 0 ? (i < n - 1 ? k + 1 : -1) : e === 1 ? (i > 0 ? k - 1 : -1) : e === 2 ? k + n : k - n;
        if (o < 0 || o >= this.reach.length || this.tried[o]) continue;
        budget--;
        const y = this.feel.step(from, this.x(o), this.z(o));
        if (Number.isNaN(y) || Math.abs(y - this.y0) > this.climb) { this.tried[o] = 1; continue; }
        this.add(o, y);
        if (this.count >= this.cap) return;
      }
    }
  }

  idx(x: number, z: number) {
    const i = Math.round((x - this.ox) / CELL) + this.half, j = Math.round((z - this.oz) / CELL) + this.half;
    return i < 0 || j < 0 || i >= this.n || j >= this.n ? -1 : j * this.n + i;
  }

  near(p: Point, r = 1.5, dy = 1) {
    const k = this.idx(p.x, p.z);
    if (k >= 0 && this.reach[k] && Math.abs(this.ys[k] - p.y) < dy) return k;
    const i0 = Math.round((p.x - this.ox) / CELL) + this.half, j0 = Math.round((p.z - this.oz) / CELL) + this.half, m = Math.ceil(r / CELL);
    let best = -1, bd = (r + CELL / 2) ** 2;
    for (let j = Math.max(0, j0 - m); j <= Math.min(this.n - 1, j0 + m); j++) for (let i = Math.max(0, i0 - m); i <= Math.min(this.n - 1, i0 + m); i++) {
      const o = j * this.n + i;
      if (!this.reach[o] || Math.abs(this.ys[o] - p.y) >= dy) continue;
      const d = (this.x(o) - p.x) ** 2 + (this.z(o) - p.z) ** 2;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  height(x: number, z: number, fallback: number) {
    const k = this.near({ x, y: fallback, z }, 1.2, 2.5);
    return k < 0 ? fallback : this.ys[k];
  }

  grid(): SurveyGrid {
    const none = new Uint8Array(this.reach.length);
    return { origin: [this.ox - (this.half + 0.5) * CELL, this.oz - (this.half + 0.5) * CELL], yaw: 0, cell: CELL, w: this.n, h: this.n, room: none, block: none, reach: this.reach };
  }

  spots(p: Point, lo: number, hi: number, most: number, rank: (s: Point) => number = () => 0): Point[] {
    const list: { s: Point; r: number }[] = [], every = Math.max(1, Math.floor(this.count / 600));
    for (let a = 0; a < this.count; a += every) {
      const k = this.order[a], x = this.x(k), z = this.z(k), d = Math.hypot(x - p.x, z - p.z);
      if (d < lo || d > hi) continue;
      const s = { x, y: this.ys[k], z };
      list.push({ s, r: rank(s) });
    }
    list.sort((a, b) => a.r - b.r);
    const out: Point[] = [];
    for (const { s } of list) {
      if (out.length >= most) break;
      if (out.every((o) => Math.hypot(o.x - s.x, o.z - s.z) > 1.8)) out.push(s);
    }
    return out;
  }
}
