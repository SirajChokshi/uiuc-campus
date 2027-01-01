import type { P3 } from '../../../meta.ts';
import type { Shape } from '../../shapes.ts';

export interface Near { solid: Float32Array; lens: Float32Array }

export interface Placed extends Shape { e: number[]; glows: boolean }

export const SIDE = 2, UP = 1.4, DOWN = 10, LENS = 0.8;

class Soup {
  a = new Float32Array(9 * 256); n = 0;
  push(W: Float32Array, i: number, j: number, k: number, x: number, y: number, z: number) {
    if (this.n + 9 > this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; }
    const a = this.a, n = this.n;
    a[n] = W[i] - x; a[n + 1] = W[i + 1] - y; a[n + 2] = W[i + 2] - z;
    a[n + 3] = W[j] - x; a[n + 4] = W[j + 1] - y; a[n + 5] = W[j + 2] - z;
    a[n + 6] = W[k] - x; a[n + 7] = W[k + 1] - y; a[n + 8] = W[k + 2] - z;
    this.n = n + 9;
  }
  done() { return this.a.slice(0, this.n); }
}

const CELL = 4, CHUNK = 6000;
const cellKey = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export function* steps(lamps: P3[], jobs: Iterable<Placed>): Generator<void, Near[]> {
  const solid = lamps.map(() => new Soup()), lens = lamps.map(() => new Soup());
  const grid = new Map<number, number[]>();
  let gx0 = Infinity, gx1 = -Infinity, gz0 = Infinity, gz1 = -Infinity;
  lamps.forEach(([x, , z], n) => {
    gx0 = Math.min(gx0, x - SIDE); gx1 = Math.max(gx1, x + SIDE); gz0 = Math.min(gz0, z - SIDE); gz1 = Math.max(gz1, z + SIDE);
    for (let i = Math.floor((x - SIDE) / CELL); i <= Math.floor((x + SIDE) / CELL); i++)
      for (let j = Math.floor((z - SIDE) / CELL); j <= Math.floor((z + SIDE) / CELL); j++) {
        const k = cellKey(i, j), c = grid.get(k);
        if (c) c.push(n); else grid.set(k, [n]);
      }
  });
  const all = lamps.map((_, i) => i);
  let W = new Float32Array(3 * 4096), work = 0;
  for (const { pos, idx, e, glows } of jobs) {
    const r = glows ? LENS : SIDE, up = glows ? LENS : UP, down = glows ? LENS : DOWN;
    const count = pos.length / 3, n = idx ? idx.length : count;
    if (W.length < count * 3) W = new Float32Array(count * 3);
    for (let i = 0; i < count * 3; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      W[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; W[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; W[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      if (++work > CHUNK * 4) { work = 0; yield; }
    }
    const out = glows ? lens : solid;
    for (let t = 0; t + 2 < n; t += 3) {
      if (++work > CHUNK) { work = 0; yield; }
      const i = (idx ? idx[t] : t) * 3, j = (idx ? idx[t + 1] : t + 1) * 3, k = (idx ? idx[t + 2] : t + 2) * 3;
      const x0 = Math.min(W[i], W[j], W[k]), x1 = Math.max(W[i], W[j], W[k]);
      if (x1 < gx0 || x0 > gx1) continue;
      const z0 = Math.min(W[i + 2], W[j + 2], W[k + 2]), z1 = Math.max(W[i + 2], W[j + 2], W[k + 2]);
      if (z1 < gz0 || z0 > gz1) continue;
      const ci = Math.floor(x0 / CELL), cj = Math.floor(z0 / CELL);
      const hit = ci === Math.floor(x1 / CELL) && cj === Math.floor(z1 / CELL) ? grid.get(cellKey(ci, cj)) : all;
      if (!hit) continue;
      const y0 = Math.min(W[i + 1], W[j + 1], W[k + 1]), y1 = Math.max(W[i + 1], W[j + 1], W[k + 1]);
      for (let h = 0; h < hit.length; h++) {
        const q = lamps[hit[h]];
        if (x1 < q[0] - r || x0 > q[0] + r || z1 < q[2] - r || z0 > q[2] + r || y1 < q[1] - down || y0 > q[1] + up) continue;
        out[hit[h]].push(W, i, j, k, q[0], q[1], q[2]);
      }
    }
  }
  return lamps.map((_, i) => ({ solid: solid[i].done(), lens: lens[i].done() }));
}

export function cast(T: Float32Array, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, from: number, to: number): number {
  let best = to;
  for (let i = 0; i < T.length; i += 9) {
    const ax = T[i], ay = T[i + 1], az = T[i + 2];
    const ux = T[i + 3] - ax, uy = T[i + 4] - ay, uz = T[i + 5] - az, vx = T[i + 6] - ax, vy = T[i + 7] - ay, vz = T[i + 8] - az;
    const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz;
    if (det > -1e-10 && det < 1e-10) continue;
    const inv = 1 / det, tx = ox - ax, ty = oy - ay, tz = oz - az, u = (tx * px + ty * py + tz * pz) * inv;
    if (u < 0 || u > 1) continue;
    const qx = ty * uz - tz * uy, qy = tz * ux - tx * uz, qz = tx * uy - ty * ux, w = (dx * qx + dy * qy + dz * qz) * inv;
    if (w < 0 || u + w > 1) continue;
    const t = (vx * qx + vy * qy + vz * qz) * inv;
    if (t >= from && t < best) best = t;
  }
  return best < to ? best : Infinity;
}

export interface Lens { c: P3; size: P3;   flat: number;   gap: number }

export function findLens(T: Float32Array): Lens | null {
  const faces: { i: number; c: P3; area: number; n: P3 }[] = [];
  for (let i = 0; i < T.length; i += 9) {
    const ux = T[i + 3] - T[i], uy = T[i + 4] - T[i + 1], uz = T[i + 5] - T[i + 2], vx = T[i + 6] - T[i], vy = T[i + 7] - T[i + 1], vz = T[i + 8] - T[i + 2];
    if (Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) > 1) continue;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, a = Math.hypot(nx, ny, nz);
    if (a < 1e-8) continue;
    faces.push({ i, c: [T[i] + (ux + vx) / 3, T[i + 1] + (uy + vy) / 3, T[i + 2] + (uz + vz) / 3], area: a / 2, n: [nx / a, ny / a, nz / a] });
  }
  let seed: P3 | null = null, gap = LENS;
  for (const f of faces) { const d = Math.hypot(...f.c); if (d < gap) { gap = d; seed = f.c; } }
  if (!seed) return null;
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  let area = 0, flat = 0;
  for (const f of faces) {
    if (Math.hypot(f.c[0] - seed[0], f.c[1] - seed[1], f.c[2] - seed[2]) > 0.75) continue;
    area += f.area; flat += f.area * Math.abs(f.n[1]);
    for (let k = 0; k < 9; k++) { lo[k % 3] = Math.min(lo[k % 3], T[f.i + k]); hi[k % 3] = Math.max(hi[k % 3], T[f.i + k]); }
  }
  return { c: [0, 1, 2].map((k) => (lo[k] + hi[k]) / 2) as P3, size: [0, 1, 2].map((k) => hi[k] - lo[k]) as P3, flat: flat / area, gap };
}
