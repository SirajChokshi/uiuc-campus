import type { Area, Polygon, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon } from '../../../core/geo.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const WET = 0.12, SWIM_IN = 1.2, SWIM_OUT = 1.05;
export const SWIM = 2, SWIM_FAST = 3, WATERLINE = 1.3;
const REACH = 10;

interface Pool { poly: Polygon; minX: number; minZ: number; maxX: number; maxZ: number; depth: number; shelf: number; rank: number; edges: number[] | null }

function measure(r: XZ[]) {
  let a = 0, p = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) { a += r[j][0] * r[i][1] - r[i][0] * r[j][1]; p += Math.hypot(r[i][0] - r[j][0], r[i][1] - r[j][1]); }
  return [Math.abs(a / 2), p];
}

function bedOf(a: Area, size: number, width: number): [number, number] {
  const t = a.tags ?? {}, w = t.water ?? t.waterway ?? '';
  if (w === 'swimming_pool' || t.leisure === 'swimming_pool' || (!w && size < 3000 && (/\bpool\b/i.test(a.name ?? '') || (!!t.access && size < 1500)))) return [1.6, 1.2];
  const [depth, shelf] = /canal/.test(w) ? [0.6, 1.6] : /ditch|drain/.test(w) ? [0.35, 1.8] : /river|stream/.test(w) ? [0.55, 2.4] : w === 'lake' || w === 'reservoir' || size > 15000 ? [2.6, 11] : [1.8, 7];
  const k = clamp(width / (shelf * 2.2), 0.45, 1);
  return [depth * k, shelf * k];
}

export class Waters {
  private areas: readonly Area[];
  private pools: Pool[] | null = null;
  constructor(areas: readonly Area[]) { this.areas = areas; }

  private get all() {
    if (this.pools) return this.pools;
    const out: Pool[] = [];
    for (const a of this.areas) {
      if (a.kind !== 'water' || (a.polygon?.[0]?.length ?? 0) < 3) continue;
      const [size, per] = measure(a.polygon[0]);
      if (size < 4) continue;
      const t = a.tags ?? {}, [depth, shelf] = bedOf(a, size, (2 * size) / per);
      out.push({ poly: a.polygon, ...boundsOf(a.polygon[0]), depth, shelf, rank: (t.inferred === 'outline' ? 0 : 2e9) + (t.water || t.waterway ? 1e9 : 0) + size, edges: null });
    }
    return (this.pools = out.sort((p, q) => q.rank - p.rank));
  }
  private inside(p: Pool, x: number, z: number) { return x >= p.minX && x <= p.maxX && z >= p.minZ && z <= p.maxZ && inPolygon(p.poly, x, z); }

  private shore(p: Pool) {
    if (p.edges) return p.edges;
    const others = this.all.filter((o) => o !== p && o.minX < p.maxX + 1 && o.maxX > p.minX - 1 && o.minZ < p.maxZ + 1 && o.maxZ > p.minZ - 1), e: number[] = (p.edges = []);
    for (const r of p.poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [ax, az] = r[j], [bx, bz] = r[i];
      if (!others.length) { e.push(ax, az, bx, bz); continue; }
      const len = Math.hypot(bx - ax, bz - az);
      if (len < 1e-3) continue;
      const n = Math.ceil(len / 4), nx = (-(bz - az) / len) * 0.4, nz = ((bx - ax) / len) * 0.4;
      for (let q = 0; q < n; q++) {
        const x0 = ax + ((bx - ax) * q) / n, z0 = az + ((bz - az) * q) / n, x1 = ax + ((bx - ax) * (q + 1)) / n, z1 = az + ((bz - az) * (q + 1)) / n;
        const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, s = inPolygon(p.poly, mx + nx, mz + nz) ? -1 : 1;
        if (!others.some((o) => this.inside(o, mx + nx * s, mz + nz * s))) e.push(x0, z0, x1, z1);
      }
    }
    return e;
  }

  depth(x: number, z: number) {
    const p = this.all.find((q) => this.inside(q, x, z));
    if (!p) return 0.2;
    let best = REACH * REACH;
    const e = this.shore(p);
    for (let i = 0; i < e.length; i += 4) {
      const ax = e[i], az = e[i + 1], dx = e[i + 2] - ax, dz = e[i + 3] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1), ox = ax + dx * t - x, oz = az + dz * t - z;
      best = Math.min(best, ox * ox + oz * oz);
    }
    return p.depth * (1 - Math.exp(-Math.sqrt(best) / (p.shelf * 0.45)));
  }
}

export function wadePace(want: number, depth: number) {
  if (depth <= WET) return want;
  const cap = 7.5 - 4.9 * ease(WET, 0.3, depth) - 1 * ease(0.3, 1.1, depth);
  return Math.min(want, cap);
}
