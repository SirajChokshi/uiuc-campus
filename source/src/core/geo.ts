import type { Bounds, Building, Frame, Polygon, Road, TerrainGrid, WorldData, XZ } from './data.ts';

export const yawForward = (yaw: number): XZ => [-Math.sin(yaw), -Math.cos(yaw)];
export const yawFromDir = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export const toWorld = (f: Frame, lat: number, lon: number): XZ => [
  (lon - f.origin.lon) * f.projection.meters_per_degree_lon,
  -(lat - f.origin.lat) * f.projection.meters_per_degree_lat,
];
export const toLatLon = (f: Frame, x: number, z: number) => ({
  lat: f.origin.lat - z / f.projection.meters_per_degree_lat,
  lon: f.origin.lon + x / f.projection.meters_per_degree_lon,
});

export function sampleTerrain(t: TerrainGrid, x: number, z: number): number {
  const fx = Math.min(Math.max((x - t.minX) / t.cell, 0), t.cols - 1.0001);
  const fz = Math.min(Math.max((z - t.minZ) / t.cell, 0), t.rows - 1.0001);
  const c = Math.floor(fx), r = Math.floor(fz), u = fx - c, v = fz - r, n = t.cols, i = r * n + c, h = t.heights;
  if (u + v <= 1) return h[i] + (h[i + 1] - h[i]) * u + (h[i + n] - h[i]) * v;
  const far = h[i + n + 1];
  return far + (h[i + n] - far) * (1 - u) + (h[i + 1] - far) * (1 - v);
}

function inRing(ring: XZ[], x: number, z: number) {
  let inside = false;
  const n = ring.length;
  if (!n) return false;
  const last = ring[n - 1];
  let xj = last[0], zj = last[1];
  for (let i = 0; i < n; i++) {
    const p = ring[i], xi = p[0], zi = p[1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
    xj = xi; zj = zi;
  }
  return inside;
}
export function inPolygon(p: Polygon, x: number, z: number) {
  if (!inRing(p[0], x, z)) return false;
  for (let i = 1; i < p.length; i++) if (inRing(p[i], x, z)) return false;
  return true;
}

export function ringArea(r: XZ[]) {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}
export function centroid(r: XZ[]): XZ {
  let x = 0, z = 0;
  for (const p of r) { x += p[0]; z += p[1]; }
  return [x / r.length, z / r.length];
}
export function boundsOf(pts: XZ[]): Bounds {
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const x = pts[i][0], z = pts[i][1];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { minX, minZ, maxX, maxZ };
}

const cellKey = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

export class SpatialHash<T> {
  private cells = new Map<number, T[]>();
  private size: number;
  constructor(size = 64) { this.size = size; }
  insert(item: T, b: Bounds) {
    const s = this.size;
    for (let i = Math.floor(b.minX / s); i <= Math.floor(b.maxX / s); i++)
      for (let j = Math.floor(b.minZ / s); j <= Math.floor(b.maxZ / s); j++) {
        const k = cellKey(i, j), c = this.cells.get(k);
        if (c) c.push(item); else this.cells.set(k, [item]);
      }
  }
  at(x: number, z: number): readonly T[] | undefined { return this.cells.get(cellKey(Math.floor(x / this.size), Math.floor(z / this.size))); }
  query(x: number, z: number, r = 0): T[] {
    const s = this.size, i0 = Math.floor((x - r) / s), i1 = Math.floor((x + r) / s), j0 = Math.floor((z - r) / s), j1 = Math.floor((z + r) / s);
    let first: T[] | undefined, out: Set<T> | undefined;
    for (let i = i0; i <= i1; i++)
      for (let j = j0; j <= j1; j++) {
        const c = this.cells.get(cellKey(i, j));
        if (!c) continue;
        if (!first) { first = c; continue; }
        out ??= new Set(first);
        for (let k = 0; k < c.length; k++) out.add(c[k]);
      }
    return out ? [...out] : first ? first.slice() : [];
  }
}

export interface RoadHit { road: Road; x: number; z: number; dist: number;   seg: number;   dx: number; dz: number }

export const isDrivable = (r: Road) => r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'tertiary' || r.kind === 'residential' || r.kind === 'service' || r.kind === 'busway';
const anyRoad = () => true;
const RCELL = 24;

class Segments {
  roads: Road[];
  road: Int32Array; seg: Int32Array;
  f: Float64Array;
  stamp: Uint32Array; gen = 0;
  slot: Int32Array; slotGen: Uint32Array;
  private start: Int32Array; private list: Int32Array;
  private i0 = 0; private j0 = 0; private w = 0; private h = 0;

  constructor(roads: Road[]) {
    this.roads = roads;
    let n = 0, minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (const r of roads) {
      n += Math.max(0, r.points.length - 1);
      for (const p of r.points) { if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0]; if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1]; }
    }
    this.road = new Int32Array(n); this.seg = new Int32Array(n); this.f = new Float64Array(n * 5); this.stamp = new Uint32Array(n);
    this.slot = new Int32Array(roads.length); this.slotGen = new Uint32Array(roads.length);
    if (n) { this.i0 = Math.floor(minX / RCELL); this.j0 = Math.floor(minZ / RCELL); this.w = Math.floor(maxX / RCELL) - this.i0 + 1; this.h = Math.floor(maxZ / RCELL) - this.j0 + 1; }
    const box = new Int32Array(n * 4), count = new Int32Array(this.w * this.h + 1);
    let k = 0;
    roads.forEach((r, ri) => {
      for (let s = 0; s < r.points.length - 1; s++, k++) {
        const a = r.points[s], b = r.points[s + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6;
        this.road[k] = ri; this.seg[k] = s;
        this.f.set([a[0], a[1], (b[0] - a[0]) / len, (b[1] - a[1]) / len, len], k * 5);
        const c0 = Math.floor(Math.min(a[0], b[0]) / RCELL) - this.i0, c1 = Math.floor(Math.max(a[0], b[0]) / RCELL) - this.i0;
        const r0 = Math.floor(Math.min(a[1], b[1]) / RCELL) - this.j0, r1 = Math.floor(Math.max(a[1], b[1]) / RCELL) - this.j0;
        box.set([c0, c1, r0, r1], k * 4);
        for (let c = c0; c <= c1; c++) for (let q = r0; q <= r1; q++) count[c * this.h + q + 1]++;
      }
    });
    for (let i = 1; i < count.length; i++) count[i] += count[i - 1];
    this.start = count; this.list = new Int32Array(count[count.length - 1]);
    const fill = count.slice();
    for (k = 0; k < n; k++) for (let c = box[k * 4]; c <= box[k * 4 + 1]; c++) for (let q = box[k * 4 + 2]; q <= box[k * 4 + 3]; q++) this.list[fill[c * this.h + q]++] = k;
  }

  near(x: number, z: number, r: number, filter: (r: Road) => boolean, one: boolean): RoadHit[] {
    const out: RoadHit[] = [];
    if (!this.w || !(r >= 0) || !Number.isFinite(x + z)) return out;
    const c0 = Math.max(0, Math.floor((x - r) / RCELL) - this.i0), c1 = Math.min(this.w - 1, Math.floor((x + r) / RCELL) - this.i0);
    const r0 = Math.max(0, Math.floor((z - r) / RCELL) - this.j0), r1 = Math.min(this.h - 1, Math.floor((z + r) / RCELL) - this.j0);
    const gen = ++this.gen, f = this.f, multi = c0 !== c1 || r0 !== r1;
    let lim = r, l2 = r * r * (1 + 1e-9) + 1e-12, hitK = -1, hx = 0, hz = 0;
    for (let c = c0; c <= c1; c++) for (let q = r0; q <= r1; q++) {
      const cell = c * this.h + q;
      for (let m = this.start[cell], e = this.start[cell + 1]; m < e; m++) {
        const k = this.list[m];
        if (multi) { if (this.stamp[k] === gen) continue; this.stamp[k] = gen; }
        const o = k * 5, ax = f[o], az = f[o + 1], dx = f[o + 2], dz = f[o + 3], len = f[o + 4];
        let t = (x - ax) * dx + (z - az) * dz;
        t = t < 0 ? 0 : t > len ? len : t;
        const px = ax + dx * t, pz = az + dz * t, d2 = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (d2 > l2) continue;
        const ri = this.road[k], prev = !one && this.slotGen[ri] === gen ? this.slot[ri] : -1;
        const dist = Math.hypot(x - px, z - pz);
        if (one) {
          if (dist > lim || (hitK >= 0 && dist === lim)) continue;
        } else if (dist > r) continue;
        if (one) {
          if (!filter(this.roads[ri])) continue;
          lim = dist; l2 = dist * dist * (1 + 1e-9) + 1e-12; hitK = k; hx = px; hz = pz;
        } else if (prev >= 0) {
          const h = out[prev];
          if (dist < h.dist) { h.x = px; h.z = pz; h.dist = dist; h.seg = this.seg[k]; h.dx = dx; h.dz = dz; }
        } else {
          if (this.slotGen[ri] === gen) continue;
          this.slotGen[ri] = gen;
          if (!filter(this.roads[ri])) { this.slot[ri] = -2; continue; }
          this.slot[ri] = out.push({ road: this.roads[ri], seg: this.seg[k], x: px, z: pz, dist, dx, dz }) - 1;
        }
      }
    }
    if (hitK >= 0) out.push({ road: this.roads[this.road[hitK]], seg: this.seg[hitK], x: hx, z: hz, dist: lim, dx: f[hitK * 5 + 2], dz: f[hitK * 5 + 3] });
    return out;
  }
}

export class Geo {
  readonly buildings = new Map<string, Building>();
  private bHash = new SpatialHash<Building>();
  private box = new Map<Building, Bounds>();
  private segs: Segments;
  private data: WorldData;

  constructor(data: WorldData) {
    this.data = data;
    for (const b of data.buildings) { const bb = boundsOf(b.polygon[0]); this.buildings.set(b.id, b); this.bHash.insert(b, bb); this.box.set(b, bb); }
    this.segs = new Segments(data.roads);
  }

  get world(): Readonly<WorldData> { return this.data; }
  height(x: number, z: number) { return sampleTerrain(this.data.terrain, x, z); }
  openCuts(floor: (x: number, z: number) => number) {
    const t = this.data.terrain;
    this.height = (x, z) => { const y = floor(x, z); return Number.isNaN(y) ? sampleTerrain(t, x, z) : y; };
  }
  grade(x: number, z: number) { return sampleTerrain(this.data.terrain, x, z); }
  dropRoads(ids: ReadonlySet<string>) {
    const kept = this.data.roads.filter((r) => !ids.has(r.id));
    if (kept.length < this.data.roads.length) { this.data.roads = kept; this.segs = new Segments(kept); }
  }
  get grounds(): Pick<WorldData, 'areas' | 'props'> { return this.data; }
  buildingsNear(x: number, z: number, r: number) { return this.bHash.query(x, z, r); }
  buildingAt(x: number, z: number) {
    const c = this.bHash.at(x, z);
    if (c) for (let i = 0; i < c.length; i++) {
      const b = this.box.get(c[i])!;
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(c[i].polygon, x, z)) return c[i];
    }
    return undefined;
  }

  roadsNear(x: number, z: number, r: number, filter: (r: Road) => boolean = anyRoad): RoadHit[] {
    const out = this.segs.near(x, z, r, filter, false);
    return out.length > 1 ? out.sort((a, b) => a.dist - b.dist) : out;
  }
  nearestRoad(x: number, z: number, r = 200, filter: (r: Road) => boolean = isDrivable): RoadHit | undefined {
    if (r > 40) { const h = this.segs.near(x, z, 20, filter, true)[0] ?? (r > 160 ? this.segs.near(x, z, 80, filter, true)[0] : undefined); if (h) return h; }
    return this.segs.near(x, z, r, filter, true)[0];
  }
}
