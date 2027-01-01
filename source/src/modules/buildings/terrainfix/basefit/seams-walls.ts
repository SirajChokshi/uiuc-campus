
import { inPiece } from '../../carve.ts';
import { SURF, type MeshBuf } from '../../mesh.ts';
import { inMass, type Model } from '../../model.ts';

type Ground = (x: number, z: number) => number;

const LEVEL = 0.94;
const LEAST = 0.03, HIGHEST = 0.45;
const MEAN = 0.35;
const AREA = 2, WIDE = 0.6;
const UNDER = 0.15, BACK = 0.004;
const STEP = 1;
const PAST = 0.06, CARRY = 0.04;
const RECESS = 0.2;
const SHORTEST = 0.5;
const CELL = 1.5;
const SLICE = 1.5;

const SKIP = new Uint8Array(256);
for (const s of [SURF.foliage, SURF.glass, SURF.glass_grid, SURF.lamp, SURF.door, SURF.louver, SURF.solar, SURF.panel_translucent, SURF.metal, SURF.wood_slat, SURF.shingle, SURF.slate, SURF.seam]) SKIP[s] = 1;

export interface Skirt { ax: number; ay: number; az: number; bx: number; by: number; bz: number; ga: number; gb: number; nx: number; nz: number; col: number; surf: number }

const cellKey = (i: number, j: number) => (i + 8192) * 16384 + j + 8192;
const NONE: number[] = [];

class Near {
  private t: number[] = [];
  private ny: number[] = [];
  private cells = new Map<number, number[]>();
  add(f: Float32Array, a: number, b: number, c: number, ny: number, i0: number, i1: number, j0: number, j1: number) {
    const k = this.ny.length;
    this.t.push(f[a], f[a + 1], f[a + 2], f[b], f[b + 1], f[b + 2], f[c], f[c + 1], f[c + 2]);
    this.ny.push(ny);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const key = cellKey(i, j), l = this.cells.get(key);
      if (l) l.push(k); else this.cells.set(key, [k]);
    }
  }
  private at(x: number, z: number) { return this.cells.get(cellKey(Math.floor(x / CELL), Math.floor(z / CELL))) ?? NONE; }
  covers(x: number, z: number, lo: number, hi: number, up = true) {
    const l = this.at(x, z), T = this.t;
    for (let n = 0; n < l.length; n++) {
      const k = l[n];
      if ((up ? this.ny[k] : -this.ny[k]) < 0.5) continue;
      const o = k * 9, ax = T[o], az = T[o + 2], ux = T[o + 3] - ax, uz = T[o + 5] - az, vx = T[o + 6] - ax, vz = T[o + 8] - az;
      const d = ux * vz - uz * vx, px = x - ax, pz = z - az, p = (px * vz - pz * vx) / d, q = (ux * pz - uz * px) / d;
      if (p < -1e-4 || q < -1e-4 || p + q > 1 + 1e-4) continue;
      const y = T[o + 1] + p * (T[o + 4] - T[o + 1]) + q * (T[o + 7] - T[o + 1]);
      if (y >= lo && y <= hi) return true;
    }
    return false;
  }
  crosses(ax: number, y: number, az: number, bx: number, bz: number) {
    const A = this.at(ax, az), B = this.at(bx, bz);
    return this.hits(A, ax, y, az, bx - ax, bz - az) || (B !== A && this.hits(B, ax, y, az, bx - ax, bz - az));
  }
  private hits(l: number[], ax: number, y: number, az: number, dx: number, dz: number) {
    const T = this.t;
    for (let n = 0; n < l.length; n++) {
      const k = l[n];
      if (Math.abs(this.ny[k]) > 0.97) continue;
      const o = k * 9, ex = T[o + 3] - T[o], ey = T[o + 4] - T[o + 1], ez = T[o + 5] - T[o + 2], fx = T[o + 6] - T[o], fy = T[o + 7] - T[o + 1], fz = T[o + 8] - T[o + 2];
      const px = -dz * fy, py = dz * fx - dx * fz, pz = dx * fy, det = ex * px + ey * py + ez * pz;
      if (Math.abs(det) < 1e-12) continue;
      const tx = ax - T[o], ty = y - T[o + 1], tz = az - T[o + 2], u = (tx * px + ty * py + tz * pz) / det;
      if (u < -1e-4 || u > 1 + 1e-4) continue;
      const qx = ty * ez - tz * ey, qy = tz * ex - tx * ez, qz = tx * ey - ty * ex, v = (dx * qx + dz * qz) / det;
      if (v < -1e-4 || u + v > 1 + 1e-4) continue;
      const t = (fx * qx + fy * qy + fz * qz) / det;
      if (t >= 0 && t <= 1) return true;
    }
    return false;
  }
}

function pacer(on: boolean) {
  let since = on ? performance.now() : 0;
  return {
    due: () => on && performance.now() - since > SLICE,
    resume: () => { since = performance.now(); },
  };
}

export function skirtsOf(m: MeshBuf, from: number, ground: Ground, ceil: number, hidden?: (x: number, z: number) => boolean): Skirt[] {
  const g = find(m, from, ground, ceil, hidden ?? (() => false), false);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

function* find(m: MeshBuf, from: number, ground: Ground, ceil: number, hidden: (x: number, z: number) => boolean, paced: boolean): Generator<void, Skirt[]> {
  const f = m.f, I = m.idx, C = m.c, end = m.ni, pace = pacer(paced), memo = new Map<number, number>();
  const rough = (x: number, z: number) => {
    const i = Math.round(x / 2), j = Math.round(z / 2), k = cellKey(i, j);
    let y = memo.get(k);
    if (y === undefined) memo.set(k, (y = ground(i * 2, j * 2)));
    return y;
  };
  const tops: number[] = [], lift: number[] = [], size: number[] = [];
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, top = -Infinity, low = Infinity, total = 0;
  for (let n = from; n + 2 < end; n += 3) {
    if ((n & 1023) === 0 && pace.due()) { yield; pace.resume(); }
    const ia = I[n], a = ia * 10;
    if (f[a + 1] > ceil || f[a + 4] <= 0.3 || SKIP[C[ia * 4 + 3]] || f[a + 9] >= 1) continue;
    const b = I[n + 1] * 10, c = I[n + 2] * 10;
    const ux = f[b] - f[a], uy = f[b + 1] - f[a + 1], uz = f[b + 2] - f[a + 2], vx = f[c] - f[a], vy = f[c + 1] - f[a + 1], vz = f[c + 2] - f[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (ny < 1e-3 || ny * ny < LEVEL * LEVEL * (nx * nx + ny * ny + nz * nz)) continue;
    const mx = f[a] + (ux + vx) / 3, my = f[a + 1] + (uy + vy) / 3, mz = f[a + 2] + (uz + vz) / 3;
    let h = my - rough(mx, mz);
    if (!(h < HIGHEST + 0.5 && h > -0.7)) continue;
    if (ny > 8) h = my - ground(mx, mz);
    tops.push(n); lift.push(h); size.push(ny / 2); total += ny / 2;
    x0 = Math.min(x0, f[a], f[b], f[c]); x1 = Math.max(x1, f[a], f[b], f[c]);
    z0 = Math.min(z0, f[a + 2], f[b + 2], f[c + 2]); z1 = Math.max(z1, f[a + 2], f[b + 2], f[c + 2]);
    top = Math.max(top, f[a + 1], f[b + 1], f[c + 1]); low = Math.min(low, f[a + 1], f[b + 1], f[c + 1]);
  }
  if (total < AREA || x1 - x0 > 400 || z1 - z0 > 400) return [];

  const N = tops.length, ids = new Map<number, number>(), corner = new Int32Array(N * 3), root = new Int32Array(N);
  const up = (i: number) => { while (root[i] !== i) i = root[i] = root[root[i]]; return i; };
  for (let i = 0; i < N; i++) {
    root[i] = i;
    for (let e = 0; e < 3; e++) {
      const v = I[tops[i] + e] * 10;
      const key = (Math.round((f[v] - x0) * 200) * 131072 + Math.round((f[v + 2] - z0) * 200)) * 16384 + Math.min(16383, Math.round((f[v + 1] - low) * 200));
      let id = ids.get(key);
      if (id === undefined) ids.set(key, (id = ids.size));
      corner[i * 3 + e] = id;
    }
  }
  if (pace.due()) { yield; pace.resume(); }
  const M = ids.size, edges = new Map<number, number>(), shared = new Uint8Array(N * 3);
  for (let i = 0; i < N; i++) for (let e = 0; e < 3; e++) {
    const p = corner[i * 3 + e], q = corner[i * 3 + ((e + 1) % 3)];
    if (p === q) { shared[i * 3 + e] = 1; continue; }
    const key = p < q ? p * M + q : q * M + p, had = edges.get(key);
    if (had === undefined) edges.set(key, i * 3 + e);
    else { shared[had] = shared[i * 3 + e] = 1; root[up(i)] = up((had / 3) | 0); }
  }
  const area = new Float64Array(N), mean = new Float64Array(N), rim = new Float64Array(N);
  for (let i = 0; i < N; i++) {
    const r = up(i);
    area[r] += size[i]; mean[r] += size[i] * lift[i];
    for (let e = 0; e < 3; e++) if (!shared[i * 3 + e]) {
      const a = I[tops[i] + e] * 10, b = I[tops[i] + ((e + 1) % 3)] * 10;
      rim[r] += Math.hypot(f[b] - f[a], f[b + 2] - f[a + 2]);
    }
  }
  const paved = (r: number) => area[r] >= AREA && mean[r] / area[r] <= MEAN && (2 * area[r]) / Math.max(rim[r], 1e-6) >= WIDE;

  const rims: number[] = [], wanted = new Set<number>();
  for (let i = 0; i < N; i++) {
    if (!paved(up(i))) continue;
    for (let e = 0; e < 3; e++) {
      if (shared[i * 3 + e]) continue;
      const a = I[tops[i] + e] * 10, b = I[tops[i] + ((e + 1) % 3)] * 10, len = Math.hypot(f[b] - f[a], f[b + 2] - f[a + 2]);
      if (len < 0.02) continue;
      rims.push(i * 3 + e);
      const n = Math.ceil(len / (CELL / 2));
      for (let s = 0; s <= n; s++) {
        const x = f[a] + ((f[b] - f[a]) * s) / n, z = f[a + 2] + ((f[b + 2] - f[a + 2]) * s) / n;
        for (const u of [-0.4, 0.4]) for (const w of [-0.4, 0.4]) wanted.add(cellKey(Math.floor((x + u) / CELL), Math.floor((z + w) / CELL)));
      }
    }
  }
  if (!rims.length) return [];
  if (pace.due()) { yield; pace.resume(); }

  const near = new Near();
  for (let n = from; n + 2 < end; n += 3) {
    if ((n & 1023) === 0 && pace.due()) { yield; pace.resume(); }
    const a = I[n] * 10, b = I[n + 1] * 10, c = I[n + 2] * 10;
    if (f[a + 1] > top + 0.3 && f[b + 1] > top + 0.3 && f[c + 1] > top + 0.3) continue;
    if (f[a + 1] < low - 1 && f[b + 1] < low - 1 && f[c + 1] < low - 1) continue;
    const lx = Math.max(x0 - 0.5, Math.min(f[a], f[b], f[c])), hx = Math.min(x1 + 0.5, Math.max(f[a], f[b], f[c]));
    const lz = Math.max(z0 - 0.5, Math.min(f[a + 2], f[b + 2], f[c + 2])), hz = Math.min(z1 + 0.5, Math.max(f[a + 2], f[b + 2], f[c + 2]));
    if (hx < lx || hz < lz || C[I[n] * 4 + 3] === SURF.foliage) continue;
    const i0 = Math.floor(lx / CELL), i1 = Math.floor(hx / CELL), j0 = Math.floor(lz / CELL), j1 = Math.floor(hz / CELL);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) <= 4) {
      let hit = false;
      for (let i = i0; i <= i1 && !hit; i++) for (let j = j0; j <= j1 && !hit; j++) hit = wanted.has(cellKey(i, j));
      if (!hit) continue;
    }
    const ux = f[b] - f[a], uy = f[b + 1] - f[a + 1], uz = f[b + 2] - f[a + 2], vx = f[c] - f[a], vy = f[c + 1] - f[a + 1], vz = f[c + 2] - f[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
    if (l > 1e-8) near.add(f, a, b, c, ny / l, i0, i1, j0, j1);
  }

  const under = new Float64Array(M).fill(NaN);
  const below = (id: number, v: number) => { let y = under[id]; if (y !== y) y = under[id] = ground(f[v], f[v + 2]); return y; };
  const out: Skirt[] = [], owner: number[] = [], open = new Float64Array(N);
  for (let q = 0; q < rims.length; q++) {
    if ((q & 15) === 0 && pace.due()) { yield; pace.resume(); }
    const i = (rims[q] / 3) | 0, e = rims[q] % 3, e2 = (e + 1) % 3, r = up(i);
    const va = I[tops[i] + e], a = va * 10, b = I[tops[i] + e2] * 10;
    const ax = f[a], ay = f[a + 1], az = f[a + 2], dx = f[b] - ax, dy = f[b + 1] - ay, dz = f[b + 2] - az, len = Math.hypot(dx, dz);
    const nx = -dz / len, nz = dx / len, n = Math.ceil(len / STEP);
    let ga = NaN, run: Skirt | undefined;
    for (let s = 0; s < n; s++) {
      const t0 = s / n, t1 = (s + 1) / n, tm = (t0 + t1) / 2, last = run;
      run = undefined;
      const mx = ax + dx * tm, my = ay + dy * tm, mz = az + dz * tm, ox = mx + nx * PAST, oz = mz + nz * PAST;
      if (near.covers(ox, oz, my - CARRY, my + 0.3) || hidden(ox, oz)) { ga = NaN; continue; }
      if (ga !== ga) ga = s ? ground(ax + dx * t0, az + dz * t0) : below(corner[i * 3 + e], a);
      const bx = ax + dx * t1, by = ay + dy * t1, bz = az + dz * t1, y0 = ay + dy * t0, g0 = ga;
      const gb = (ga = s === n - 1 ? below(corner[i * 3 + e2], b) : ground(bx, bz));
      const h = Math.max(y0 - g0, by - gb);
      if (!(h >= LEAST && h <= HIGHEST)) continue;
      const gm = (g0 + gb) / 2;
      if (near.crosses(ox, gm + Math.max(0.012, (my - gm) * 0.5), oz, mx - nx * RECESS, mz - nz * RECESS)) continue;
      if (my - gm > 0.2 && near.covers(mx - nx * 0.3, mz - nz * 0.3, gm + 0.12, my - 0.01, false)) continue;
      open[r] += len / n;
      if (last && Math.abs(g0 - (last.ga + gb) / 2) < 0.05 && Math.hypot(bx - last.ax, bz - last.az) < 8) {
        last.bx = bx; last.by = by; last.bz = bz; last.gb = gb; run = last;
      } else {
        const c = va * 4;
        out.push((run = { ax: ax + dx * t0, ay: y0, az: az + dz * t0, bx, by, bz, ga: g0, gb, nx, nz, col: (C[c] << 16) | (C[c + 1] << 8) | C[c + 2], surf: C[c + 3] }));
        owner.push(r);
      }
    }
  }
  return out.filter((_, k) => open[owner[k]] >= SHORTEST);
}

export function drawSkirts(m: MeshBuf, list: readonly Skirt[]) {
  if (!list.length) return;
  const { col, surf, bay, style, cuts } = m;
  m.cuts = null; m.bay = m.style = 0;
  for (const k of list) {
    m.col = k.col; m.surf = k.surf;
    const sx = k.nx * 0.8, sz = k.nz * 0.8;
    const ax = k.ax - k.nx * BACK, az = k.az - k.nz * BACK, bx = k.bx - k.nx * BACK, bz = k.bz - k.nz * BACK;
    const la = Math.min(k.ga, k.ay) - UNDER, lb = Math.min(k.gb, k.by) - UNDER, u0 = ax * k.nz - az * k.nx, u1 = bx * k.nz - bz * k.nx;
    const p = m.v(ax, la, az, sx, 0.6, sz, u0, la), q = m.v(bx, lb, bz, sx, 0.6, sz, u1, lb);
    m.q(p, q, m.v(bx, k.by, bz, sx, 0.6, sz, u1, k.by), m.v(ax, k.ay, az, sx, 0.6, sz, u0, k.ay));
  }
  m.col = col; m.surf = surf; m.bay = bay; m.style = style; m.cuts = cuts;
}

export const laysPaving = (model: Model) => !!model.site || !!model.detail?.some((d) => d.hollows?.length);

const known = new WeakMap<object, Map<number, Skirt[]>>();

export function* closePaving(model: Model, m: MeshBuf, from: number, paced: boolean): Generator<void> {
  const D = model.detail;
  if (!D) return;
  const ground: Ground | undefined = model.site?.groundY ?? D.find((d) => d.hollows?.length)?.hollows![0].ground;
  if (!ground) return;
  let seen = known.get(D);
  if (!seen) known.set(D, (seen = new Map()));
  const key = m.ni - from;
  let list = seen.get(key);
  if (!list) {
    const B = model.box, R = 30;
    let ceil = model.base;
    for (const x of [B.minX - R, B.maxX + R]) for (const z of [B.minZ - R, B.maxZ + R]) ceil = Math.max(ceil, ground(x, z));
    const solid = model.masses.map((q, i) => ({ q, d: D[i] })).filter(({ q, d }) => q.grounded && d && d.style.arch !== 'canopy' && q.kind !== 'porch');
    const hidden = (x: number, z: number) => solid.some(({ q, d }) => inMass(q, x, z) && !d.hollows?.some((h) => h.pieces.some((k) => inPiece(k, x, z, 0.1))));
    seen.set(key, (list = yield* find(m, from, ground, ceil + 3, hidden, paced)));
  }
  drawSkirts(m, list);
}
