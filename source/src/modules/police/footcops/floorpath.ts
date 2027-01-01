import type { XZ } from '../../../core/data.ts';
import type { SurveyGrid } from '../../interiors/api.ts';

export class FloorPath {
  readonly g: SurveyGrid;
  steps: Int32Array;
  goal = -1;
  private c: number;
  private s: number;
  private queue: Int32Array;
  private count = 0;

  constructor(g: SurveyGrid) {
    this.g = g; this.c = Math.cos(g.yaw); this.s = Math.sin(g.yaw);
    this.steps = new Int32Array(g.w * g.h).fill(-1);
    this.queue = new Int32Array(g.w * g.h);
  }

  idx(x: number, z: number) {
    const g = this.g, dx = x - g.origin[0], dz = z - g.origin[1];
    const i = Math.floor((dx * this.c - dz * this.s) / g.cell), j = Math.floor((dx * this.s + dz * this.c) / g.cell);
    return i < 0 || j < 0 || i >= g.w || j >= g.h ? -1 : j * g.w + i;
  }
  at(k: number): XZ {
    const { w, cell, origin } = this.g, u = ((k % w) + 0.5) * cell, v = (Math.floor(k / w) + 0.5) * cell;
    return [origin[0] + u * this.c + v * this.s, origin[1] - u * this.s + v * this.c];
  }
  private open(k: number) { const g = this.g, i = k % g.w; return k >= g.w && k < g.w * (g.h - 1) && i > 0 && i < g.w - 1 && !!g.reach[k]; }

  near(x: number, z: number, r = 2.5, reached = false) {
    const g = this.g, k = this.idx(x, z), ok = (o: number) => this.open(o) && (!reached || this.steps[o] >= 0);
    if (k < 0) return -1;
    if (ok(k)) return k;
    const i0 = k % g.w, j0 = Math.floor(k / g.w), n = Math.ceil(r / g.cell);
    let best = -1, bd = Infinity;
    for (let j = Math.max(1, j0 - n); j <= Math.min(g.h - 2, j0 + n); j++) for (let i = Math.max(1, i0 - n); i <= Math.min(g.w - 2, i0 + n); i++) {
      const d = (i - i0) ** 2 + (j - j0) ** 2, o = j * g.w + i;
      if (d < bd && ok(o)) { bd = d; best = o; }
    }
    return best;
  }

  aim(x: number, z: number, range = 90) {
    const k = this.near(x, z), { w, cell } = this.g;
    if (k < 0) return false;
    if (k === this.goal) return true;
    for (let i = 0; i < this.count; i++) this.steps[this.queue[i]] = -1;
    this.goal = k;
    const st = this.steps, q = this.queue, max = Math.ceil(range / cell);
    q[0] = k; st[k] = 0;
    let n = 1;
    for (let a = 0; a < n; a++) {
      const m = q[a], d = st[m] + 1;
      if (d > max) break;
      for (let e = 0; e < 4; e++) {
        const o = m + (e === 0 ? 1 : e === 1 ? -1 : e === 2 ? w : -w);
        if (st[o] < 0 && this.open(o)) { st[o] = d; q[n++] = o; }
      }
    }
    this.count = n;
    return true;
  }

  left(x: number, z: number) { const k = this.near(x, z, 1.5, true); return k < 0 ? Infinity : this.steps[k] * this.g.cell * 0.9; }

  private clear(ax: number, az: number, bx: number, bz: number) {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / (this.g.cell * 0.5));
    for (let i = 1; i <= n; i++) { const k = this.idx(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n); if (k < 0 || !this.open(k)) return false; }
    return true;
  }

  next(x: number, z: number): XZ | null {
    let k = this.near(x, z, 2.5, true);
    if (k < 0) return null;
    if (k !== this.idx(x, z)) return this.at(k);
    const w = this.g.w, st = this.steps, around = [1, -1, w, -w, w + 1, w - 1, -w + 1, -w - 1];
    let out = this.at(k);
    for (let i = 0, n = Math.ceil(8 / this.g.cell); i < n && st[k] > 0; i++) {
      let b = k;
      for (let e = 7; e >= 0; e--) {
        const o = k + around[e];
        if (st[o] < 0 || st[o] >= st[b]) continue;
        if (e >= 4 && (!this.open(k + (around[e] > 0 ? w : -w)) || !this.open(k + (e % 2 ? -1 : 1)))) continue;
        b = o;
      }
      if (b === k) break;
      k = b;
      if (i === 0) { out = this.at(k); continue; }
      if (i % 3 === 0 || st[k] === 0) { const p = this.at(k); if (this.clear(x, z, p[0], p[1])) out = p; else break; }
    }
    return out;
  }

  ring(lo: number, hi: number, most = 16): XZ[] {
    const f = this.g.cell * 0.9, list: XZ[] = [];
    let seen = 0;
    for (let i = 0; i < this.count; i++) { const d = this.steps[this.queue[i]] * f; if (d >= lo && d <= hi) seen++; }
    const every = Math.max(1, Math.floor(seen / (most * 3)));
    for (let i = 0, m = 0; i < this.count && list.length < most; i++) {
      const k = this.queue[i], d = this.steps[k] * f;
      if (d < lo || d > hi || m++ % every) continue;
      const p = this.at(k);
      if (list.every((o) => Math.hypot(o[0] - p[0], o[1] - p[1]) > 3)) list.push(p);
    }
    return list;
  }
}
