
import type { Tris } from '../../../nature/built.ts';

const CELL = 4;
const BELOW = 0.5, ABOVE = 6;
const STEP = 0.12;
const MOST = 2.6;
const ROOM = 3;

const key = (i: number, j: number) => (i + 8192) * 16384 + (j + 8192);

export class Footing {
  private cells = new Map<number, number[]>();
  private ground: (x: number, z: number) => number;
  private wanted: (x: number, z: number) => boolean;
  private want = new Map<number, number>();

  constructor(ground: (x: number, z: number) => number, wanted: (x: number, z: number) => boolean = () => true) {
    this.ground = ground; this.wanted = wanted;
  }

  private base(i: number, j: number) {
    const k = key(i, j);
    let g = this.want.get(k);
    if (g === undefined) {
      const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL;
      this.want.set(k, (g = this.wanted(x, z) ? this.ground(x, z) : NaN));
    }
    return g;
  }

  add(t: Tris, earth = false, from = t.start ?? 0, to = t.end ?? (t.idx ? t.idx.length : Math.floor(t.pos.length / (t.stride ?? 3)))) {
    const P = t.pos, S = t.stride ?? 3, O = t.offset ?? 0, I = t.idx, M = t.m, v = V;
    for (let n = from; n + 2 < to; n += 3) {
      const a = I ? I[n] : n;
      if (t.skip?.(a)) continue;
      for (let k = 0; k < 3; k++) {
        const o = (I ? I[n + k] : n + k) * S + O, x = P[o], y = P[o + 1], z = P[o + 2];
        if (M) { v[k * 3] = M[0] * x + M[4] * y + M[8] * z + M[12]; v[k * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; v[k * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; }
        else { v[k * 3] = x; v[k * 3 + 1] = y; v[k * 3 + 2] = z; }
      }
      const ux = v[3] - v[0], uy = v[4] - v[1], uz = v[5] - v[2], wx = v[6] - v[0], wy = v[7] - v[1], wz = v[8] - v[2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (Math.abs(ny) < 1e-5 || Math.abs(ny) < (earth ? 0.3 : 0.6) * Math.sqrt(nx * nx + ny * ny + nz * nz)) continue;
      const x0 = Math.min(v[0], v[3], v[6]), x1 = Math.max(v[0], v[3], v[6]), z0 = Math.min(v[2], v[5], v[8]), z1 = Math.max(v[2], v[5], v[8]);
      if (!(x1 - x0 < 1000 && z1 - z0 < 1000)) continue;
      const lo = Math.min(v[1], v[4], v[7]), hi = Math.max(v[1], v[4], v[7]);
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
        const g = this.base(i, j);
        if (!(hi > g - BELOW - 1 && lo < g + ABOVE + 1)) continue;
        const k = key(i, j);
        let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        for (let q = 0; q < 9; q++) c.push(v[q]);
        c.push(earth ? 1 : 0);
      }
    }
  }

  top(x: number, z: number, lo: number, hi: number, earth?: boolean) {
    const c = this.cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL)));
    let best = -Infinity;
    if (!c) return best;
    for (let q = 0; q < c.length; q += 10) {
      if (earth !== undefined && (c[q + 9] === 1) !== earth) continue;
      const ax = c[q], az = c[q + 2], ux = c[q + 3] - ax, uz = c[q + 5] - az, wx = c[q + 6] - ax, wz = c[q + 8] - az, det = ux * wz - uz * wx;
      const px = x - ax, pz = z - az, s = (px * wz - pz * wx) / det, r = (ux * pz - uz * px) / det;
      if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
      const y = c[q + 1] + (c[q + 4] - c[q + 1]) * s + (c[q + 7] - c[q + 1]) * r;
      if (y >= lo && y <= hi && y > best) best = y;
    }
    return best;
  }

  seat(x: number, z: number, g: number, r = 0.3) {
    if (!this.cells.has(key(Math.floor(x / CELL), Math.floor(z / CELL)))) return g;
    const d = Math.max(0.3, Math.min(0.8, r)), ring = (q: number, n: number, k: number): [number, number] => [x + Math.cos((q * 2 * Math.PI) / n) * k, z + Math.sin((q * 2 * Math.PI) / n) * k];
    let at = g;
    const e = this.top(x, z, g - BELOW, g + ABOVE, true);
    if (e > g + STEP) {
      let low = e;
      for (let q = 0; q < 6; q++) { const [u, v] = ring(q, 6, d), s = this.top(u, v, g - BELOW, g + ABOVE, true); low = Math.min(low, Math.max(g, s)); }
      at = Math.max(g, Math.max(low, e - d));
    }
    const y = this.top(x, z, at - BELOW, at + MOST, false);
    if (!(y > at + STEP) || this.top(x, z, y + 0.3, y + ROOM, false) > y) return at;
    let low = y, held = 0;
    for (let q = 0; q < 8; q++) {
      const [u, v] = ring(q, 8, Math.max(0.8, d + 0.4)), s = this.top(u, v, at - BELOW, at + MOST, false);
      if (Math.abs(s - y) < 0.55) { held++; if (s < low) low = s; }
    }
    return held >= 6 ? Math.max(at, Math.min(y, low + 0.1)) : at;
  }

  built(x: number, z: number, y: number) {
    return [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => this.top(x + a, z + b, y - 0.2, y + MOST, false) > -Infinity);
  }

  caught(x: number, z: number, y: number) {
    return this.top(x, z, y + 0.5, y + MOST, false) > y;
  }
}

const V = new Float64Array(9);
