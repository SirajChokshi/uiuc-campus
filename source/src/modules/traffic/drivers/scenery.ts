import type { Area, Bounds } from '../../../core/data.ts';
import { boundsOf, inPolygon, SpatialHash, type Geo } from '../../../core/geo.ts';
import { Heap } from './nav.ts';
import type { Scenery } from './pilot.ts';

export class Terrain implements Scenery {
  private geo: Pick<Geo, 'buildingAt'>;
  private water = new SpatialHash<{ a: Area; b: Bounds }>(128);
  live?: (ax: number, az: number, bx: number, bz: number, y: number) => boolean;

  constructor(geo: Pick<Geo, 'buildingAt'>, areas: Area[] = []) {
    this.geo = geo;
    for (const a of areas) if (a.kind === 'water' && a.polygon?.[0]?.length > 2) { const b = boundsOf(a.polygon[0]); this.water.insert({ a, b }, b); }
  }

  solid(x: number, z: number) {
    if (this.geo.buildingAt(x, z)) return true;
    const w = this.water.at(x, z);
    if (w) for (const { a, b } of w) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(a.polygon, x, z)) return true;
    return false;
  }

  walls(ax: number, az: number, bx: number, bz: number, hw: number) {
    const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / 2));
    const ox = (-(bz - az) / (d || 1)) * hw, oz = ((bx - ax) / (d || 1)) * hw;
    for (let i = 1; i <= n; i++) {
      const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
      if (this.solid(x, z) || (hw > 0.4 && (this.solid(x + ox, z + oz) || this.solid(x - ox, z - oz)))) return true;
    }
    return false;
  }

  blocked(ax: number, az: number, bx: number, bz: number, hw: number, y?: number) {
    return this.walls(ax, az, bx, bz, hw) || (y !== undefined && !!this.live?.(ax, az, bx, bz, y));
  }
}

export function across(sc: Scenery | Terrain, ax: number, az: number, bx: number, bz: number, hw: number, budget = 2500): number[] | null {
  const walls = 'walls' in sc ? (p: number, q: number, r: number, s: number, w: number) => sc.walls(p, q, r, s, w) : (p: number, q: number, r: number, s: number, w: number) => sc.blocked(p, q, r, s, w);
  const d = Math.hypot(bx - ax, bz - az);
  if (d < 1) return [ax, az, bx, bz];
  if (!walls(ax, az, bx, bz, hw)) return [ax, az, bx, bz];
  if (d > 320) return null;
  const cell = d > 120 ? 5 : 3, pad = Math.max(70, d * 0.5);
  const x0 = Math.min(ax, bx) - pad, z0 = Math.min(az, bz) - pad;
  const W = Math.ceil((Math.abs(bx - ax) + 2 * pad) / cell) + 1, H = Math.ceil((Math.abs(bz - az) + 2 * pad) / cell) + 1;
  const id = (x: number, z: number) => Math.round((z - z0) / cell) * W + Math.round((x - x0) / cell);
  const X = (i: number) => x0 + (i % W) * cell, Z = (i: number) => z0 + Math.floor(i / W) * cell;
  const state = new Uint8Array(W * H), g = new Float64Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1);
  const free = (i: number) => (state[i] ||= sc.solid(X(i), Z(i)) || sc.solid(X(i) + hw, Z(i) + hw) || sc.solid(X(i) - hw, Z(i) - hw) ? 2 : 1) === 1;
  const s = id(ax, az), e = id(bx, bz), heap = new Heap();
  state[s] = state[e] = 1; g[s] = 0; heap.push(0, s);
  let found = false;
  while (heap.size && budget-- > 0) {
    const i = heap.pop();
    if (i === e) { found = true; break; }
    if (state[i] === 3) continue;
    state[i] = 3;
    const ci = i % W, cj = (i - ci) / W;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = ci + di, nj = cj + dj;
      if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
      const j = nj * W + ni, ng = g[i] + (di && dj ? 1.414 : 1) * cell;
      if (ng >= g[j] - 1e-6 || state[j] === 3 || !free(j)) continue;
      g[j] = ng; from[j] = i;
      heap.push(ng + 1.2 * Math.hypot(X(j) - bx, Z(j) - bz), j);
    }
  }
  if (!found) return null;
  const chain: number[] = [];
  for (let i = from[e]; i >= 0 && i !== s; i = from[i]) chain.push(i);
  chain.reverse();
  const pts: [number, number][] = [[ax, az], ...chain.map((i) => [X(i), Z(i)] as [number, number]), [bx, bz]], out = [ax, az];
  for (let i = 0; i < pts.length - 1; ) {
    let j = Math.min(pts.length - 1, i + 30);
    while (j > i + 1 && walls(pts[i][0], pts[i][1], pts[j][0], pts[j][1], hw)) j--;
    out.push(pts[j][0], pts[j][1]);
    i = j;
  }
  return out;
}
