import type { Polygon, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon } from '../../core/geo.ts';

export interface Solid { x: number; z: number; hw: number; hd: number; yaw: number }

export interface Stand { x: number; z: number; room: number; gap: number }

const CELL = 0.1;
const PASS = 0.32, WIDE = 0.8;

export function floorMap(box: [number, number, number, number], rooms: { id: number; poly: Polygon }[], floor: number[][] | null, solids: Solid[], starts: XZ[]): Stand[] {
  const [x0, z0, x1, z1] = box, nx = Math.max(1, Math.ceil((x1 - x0) / CELL)), nz = Math.max(1, Math.ceil((z1 - z0) / CELL)), n = nx * nz;
  const X = (k: number) => x0 + ((k % nx) + 0.5) * CELL, Z = (k: number) => z0 + (Math.floor(k / nx) + 0.5) * CELL;
  const each = (a: number, b: number, c: number, d: number, fn: (k: number, x: number, z: number) => void) => {
    const i0 = Math.max(0, Math.floor((a - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((c - x0) / CELL));
    const j0 = Math.max(0, Math.floor((b - z0) / CELL)), j1 = Math.min(nz - 1, Math.floor((d - z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * nx + i, x0 + (i + 0.5) * CELL, z0 + (j + 0.5) * CELL);
  };
  const gap = new Float32Array(n).fill(floor ? 0 : WIDE), room = new Int32Array(n).fill(-1);
  for (const [ax, az, bx, bz, cx, cz] of floor ?? []) {
    each(Math.min(ax, bx, cx), Math.min(az, bz, cz), Math.max(ax, bx, cx), Math.max(az, bz, cz), (k, x, z) => {
      if (gap[k]) return;
      const p = (bx - ax) * (z - az) - (bz - az) * (x - ax), q = (cx - bx) * (z - bz) - (cz - bz) * (x - bx), r = (ax - cx) * (z - cz) - (az - cz) * (x - cx), e = 0.01;
      if ((p >= -e && q >= -e && r >= -e) || (p <= e && q <= e && r <= e)) gap[k] = WIDE;
    });
  }
  for (const { id, poly } of rooms) {
    const b = boundsOf(poly[0]);
    each(b.minX, b.minZ, b.maxX, b.maxZ, (k, x, z) => { if (gap[k] && room[k] < 0 && inPolygon(poly, x, z)) room[k] = id; });
  }
  for (let k = 0; k < n; k++) if (room[k] < 0) gap[k] = 0;
  for (const s of solids) {
    const c = Math.cos(s.yaw), sn = Math.sin(s.yaw);
    const ex = Math.abs(c * s.hw) + Math.abs(sn * s.hd) + WIDE, ez = Math.abs(sn * s.hw) + Math.abs(c * s.hd) + WIDE;
    each(s.x - ex, s.z - ez, s.x + ex, s.z + ez, (k, x, z) => {
      if (!gap[k]) return;
      const dx = x - s.x, dz = z - s.z;
      const u = Math.max(0, Math.abs(dx * c - dz * sn) - s.hw), v = Math.max(0, Math.abs(dx * sn + dz * c) - s.hd), d = Math.sqrt(u * u + v * v);
      if (d < gap[k]) gap[k] = d;
    });
  }
  const seen = new Uint8Array(n), todo: number[] = [];
  for (const [sx, sz] of starts) {
    let best = -1, bd = Infinity;
    each(sx - 0.8, sz - 0.8, sx + 0.8, sz + 0.8, (k, x, z) => { const d = Math.hypot(x - sx, z - sz); if (gap[k] >= PASS && d < 0.8 && d < bd) { bd = d; best = k; } });
    if (best >= 0 && !seen[best]) { seen[best] = 1; todo.push(best); }
  }
  const cells: Stand[] = [];
  const visit = (m: number) => { if (!seen[m] && gap[m] >= PASS) { seen[m] = 1; todo.push(m); } };
  while (todo.length) {
    const k = todo.pop()!, i = k % nx;
    cells.push({ x: X(k), z: Z(k), room: room[k], gap: gap[k] });
    if (i > 0) visit(k - 1);
    if (i < nx - 1) visit(k + 1);
    if (k >= nx) visit(k - nx);
    if (k + nx < n) visit(k + nx);
  }
  return cells;
}

export const ROOMY = 0.5;

export function pickSpot<T extends { x: number; z: number }>(cells: T[], x: number, z: number, away: number, penalty: (c: T) => number, fits?: (c: T) => boolean): T | null {
  const all = cells.map((c) => ({ c, d: Math.hypot(c.x - x, c.z - z) }));
  const least = Math.min(away, all.reduce((m, q) => Math.max(m, q.d), 0) * 0.7);
  const scored = all.filter((q) => q.d >= least).map(({ c, d }) => ({ c, s: d + penalty(c) })).sort((a, b) => a.s - b.s);
  for (let i = 0; i < scored.length; i += i < 20 ? 1 : 4) if (!fits || fits(scored[i].c)) return scored[i].c;
  return null;
}
