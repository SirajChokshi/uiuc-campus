import type { XZ } from '../../../core/data.ts';
import type { Carriageways, Driveway } from '../../world/api.ts';
import { cellKey, segT } from '../util.ts';
import type { Curb, CurbSource } from './lanes.ts';

interface Piece {   e: Float64Array; half: number; ring: boolean; x0: number; z0: number; x1: number; z1: number }
type Source = Driveway | Carriageways['junctions'][number];
const REACH = 12, RAISED = 2, COARSE = 64, FINE = 16;

export function drawnCurbs(read: () => Carriageways, ground: (x: number, z: number) => number): CurbSource {
  const coarse = new Map<number, Source[]>(), fine = new Map<number, Piece[] | null>();
  const file = (s: Source, pts: readonly XZ[], m: number) => {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (let i = 0; i < pts.length; i++) { const p = pts[i]; if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
    for (let i = Math.floor((x0 - m) / COARSE), i1 = Math.floor((x1 + m) / COARSE); i <= i1; i++)
      for (let j = Math.floor((z0 - m) / COARSE), j1 = Math.floor((z1 + m) / COARSE); j <= j1; j++) {
        const k = cellKey(i, j), l = coarse.get(k);
        if (l) l.push(s); else coarse.set(k, [s]);
      }
  };
  const { ways, junctions } = read();
  for (const w of ways) if (!w.minor && w.points.length > 1) file(w, w.points, w.half + REACH);
  for (const j of junctions) if (!j.minor && !(j.deck !== undefined && j.deck - ground(j.ring[0][0], j.ring[0][1]) > RAISED)) file(j, j.ring, REACH);

  const fill = (i: number, j: number) => {
    const x0 = i * FINE, z0 = j * FINE, x1 = x0 + FINE, z1 = z0 + FINE, out: Piece[] = [];
    const put = (e: Float64Array, half: number, ring: boolean, a: number, b: number, c: number, d: number) => {
      const m = half + REACH;
      if (a - m <= x1 && c + m >= x0 && b - m <= z1 && d + m >= z0) out.push({ e, half, ring, x0: a - m, z0: b - m, x1: c + m, z1: d + m });
    };
    for (const s of coarse.get(cellKey(Math.floor(x0 / COARSE), Math.floor(z0 / COARSE))) ?? []) {
      if ('ring' in s) {
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
        for (const [x, z] of s.ring) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, z); d = Math.max(d, z); }
        if (a - REACH <= x1 && c + REACH >= x0 && b - REACH <= z1 && d + REACH >= z0) put(edges(s.ring), 0, true, a, b, c, d);
        continue;
      }
      const m = s.half + REACH;
      for (let k = 1; k < s.points.length; k++) {
        const p = s.points[k - 1], q = s.points[k], a = Math.min(p[0], q[0]), c = Math.max(p[0], q[0]), b = Math.min(p[1], q[1]), d = Math.max(p[1], q[1]);
        if (a - m > x1 || c + m < x0 || b - m > z1 || d + m < z0) continue;
        if (s.deck && (s.deck[k] + s.deck[k - 1]) / 2 - ground((p[0] + q[0]) / 2, (p[1] + q[1]) / 2) > RAISED) continue;
        put(Float64Array.of(p[0], p[1], q[0], q[1]), s.half, false, a, b, c, d);
      }
    }
    return out.length ? out : null;
  };
  let lastK = -1, last: Piece[] | null = null;
  return (x, z, max): Curb | null => {
    const i = Math.floor(x / FINE), j = Math.floor(z / FINE), k = cellKey(i, j);
    if (k !== lastK) {
      let l = fine.get(k);
      if (l === undefined) { if (fine.size > 6000) fine.clear(); fine.set(k, (l = fill(i, j))); }
      lastK = k; last = l;
    }
    if (!last) return null;
    let gap = Math.min(max, REACH), nx = 0, nz = 0, hit = false;
    for (const p of last) {
      if (x < p.x0 || x > p.x1 || z < p.z0 || z > p.z1) continue;
      const e = p.e;
      if (!p.ring) {
        const t = segT(x, z, e[0], e[1], e[2], e[3]), dx = x - (e[0] + (e[2] - e[0]) * t), dz = z - (e[1] + (e[3] - e[1]) * t), d = Math.sqrt(dx * dx + dz * dz), g = d - p.half;
        if (g >= gap) continue;
        gap = g; hit = true;
        if (d > 1e-4) { nx = dx / d; nz = dz / d; } else { const L = Math.hypot(e[2] - e[0], e[3] - e[1]) || 1; nx = -(e[3] - e[1]) / L; nz = (e[2] - e[0]) / L; }
        continue;
      }
      let best = Infinity, bx = 0, bz = 0, inside = false;
      for (let n = 0; n < e.length; n += 4) {
        const ax = e[n], az = e[n + 1], cx = e[n + 2], cz = e[n + 3];
        if (az > z !== cz > z && x < ax + ((cx - ax) * (z - az)) / (cz - az)) inside = !inside;
        const t = segT(x, z, ax, az, cx, cz), dx = ax + (cx - ax) * t - x, dz = az + (cz - az) * t - z, d = dx * dx + dz * dz;
        if (d < best) { best = d; bx = dx; bz = dz; }
      }
      const d = Math.sqrt(best), g = inside ? -d : d;
      if (g >= gap) continue;
      gap = g; hit = true;
      const s = (inside ? 1 : -1) / (d || 1);
      nx = bx * s; nz = bz * s;
    }
    return hit ? { gap, nx, nz, minor: false } : null;
  };
}

function edges(r: readonly XZ[]) {
  const e = new Float64Array(r.length * 4);
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { e[i * 4] = r[j][0]; e[i * 4 + 1] = r[j][1]; e[i * 4 + 2] = r[i][0]; e[i * 4 + 3] = r[i][1]; }
  return e;
}
