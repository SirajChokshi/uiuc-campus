export const SIZE = 64;
export const CELL = 0.75;
export const SPAN = SIZE * CELL;
export const HEADROOM = 2.2;
export const UNDER = 0.6;
export const REACH = 20;

const H = SIZE / 2, WRAP = SIZE - 1, NONE = -1e4;
const FILL = 256, SWEEP = 12, CATCH_UP = 64;

export const slot = (i: number, j: number) => ((j & WRAP) << 6) | (i & WRAP);

export interface Overhead {
  top(x: number, z: number, from: number): number;
  land(x: number, z: number): number;
}

const ORDER = (() => {
  const o = Array.from({ length: SIZE * SIZE }, (_, k) => k);
  const r = (k: number) => Math.max(Math.abs((k & WRAP) - H + 0.5), Math.abs((k >> 6) - H + 0.5));
  return Int32Array.from(o.sort((a, b) => r(a) - r(b)));
})();

export class ShelterGrid {
  readonly ceil = new Float32Array(SIZE * SIZE).fill(NONE);
  cx = 0;
  cz = 0;
  live = false;
  dirty = false;
  private from = 0;
  private next = SIZE * SIZE;
  private sweep = 0;
  private eager = 0;
  private world: Overhead;

  constructor(world: Overhead) { this.world = world; }

  reset() { this.live = false; }

  private probe(i: number, j: number) {
    const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, k = slot(i, j);
    const land = this.world.land(x, z), top = this.world.top(x, z, Math.max(land, this.from) + 150);
    const ceil = top - land > HEADROOM ? Math.fround(top - UNDER) : NONE;
    if (ceil !== this.ceil[k]) this.dirty = true;
    this.ceil[k] = ceil;
  }

  update(x: number, y: number, z: number, all: boolean) {
    const ci = Math.floor(x / CELL), cj = Math.floor(z / CELL), di = ci - this.cx, dj = cj - this.cz;
    if (!this.live || Math.abs(di) > 24 || Math.abs(dj) > 24 || Math.abs(y - this.from) > 60) {
      this.cx = ci; this.cz = cj; this.from = y; this.next = 0; this.sweep = 0; this.eager = SIZE * SIZE * 2; this.live = true; this.dirty = true;
      this.ceil.fill(NONE);
      this.fill(all ? SIZE * SIZE : 576);
      return;
    }
    if (this.next < SIZE * SIZE) { this.fill(all ? SIZE * SIZE : this.next + FILL); return; }
    if (Math.abs(di) >= 4 || Math.abs(dj) >= 4) {
      const oi = this.cx, oj = this.cz;
      this.cx = ci; this.cz = cj; this.dirty = true;
      for (let j = cj - H; j < cj + H; j++) {
        const row = j < oj - H || j >= oj + H;
        for (let i = ci - H; i < ci + H; i++) if (row || i < oi - H || i >= oi + H) this.probe(i, j);
      }
      return;
    }
    const count = all ? FILL : this.eager > 0 ? CATCH_UP : SWEEP;
    this.eager = Math.max(0, this.eager - count);
    for (let n = 0; n < count; n++) {
      const k = ORDER[this.sweep];
      this.sweep = (this.sweep + 1) % (SIZE * SIZE);
      this.probe(this.cx - H + (k & WRAP), this.cz - H + (k >> 6));
    }
  }

  private fill(to: number) {
    for (to = Math.min(to, SIZE * SIZE); this.next < to; this.next++) {
      const k = ORDER[this.next];
      this.probe(this.cx - H + (k & WRAP), this.cz - H + (k >> 6));
    }
  }

  at(x: number, z: number) {
    if (!this.live) return -1;
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL);
    return i < this.cx - H || i >= this.cx + H || j < this.cz - H || j >= this.cz + H ? -1 : slot(i, j);
  }

  covers(x: number, y: number, z: number) {
    const k = this.at(x, z);
    return k >= 0 && y < this.ceil[k];
  }

  ahead(x: number, y: number, z: number, dx: number, dz: number, half: number) {
    if (!this.covers(x, y, z)) return 0;
    const a0 = Math.atan2(dz, dx);
    let least = REACH;
    for (let s = -2; s <= 2; s++) {
      const a = a0 + (s / 2) * half, ux = Math.cos(a) * CELL, uz = Math.sin(a) * CELL;
      for (let n = 1; n * CELL < least; n++) if (!this.covers(x + ux * n, y, z + uz * n)) { least = (n - 0.5) * CELL; break; }
    }
    return least;
  }
}
