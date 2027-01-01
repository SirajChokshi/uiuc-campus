import type { Area, Bounds, Building, Road, WorldData, XZ } from '../../../core/data.ts';
import { groundOf, wayOf, type Ground, type Way } from './map-style.ts';

export const CELL = 256;

export interface Patch { a: Area; ground: Ground; size: number }
export interface Strip { r: Road; way: Way }
export interface Cell {
  x0: number; z0: number; x1: number; z1: number;
  patches: Patch[]; water: Area[]; strips: Strip[]; blocks: Building[];
  built?: unknown;
}

const ok = (p: XZ[][] | undefined): p is XZ[][] => (p?.[0]?.length ?? 0) >= 3;
const box = [0, 0, 0, 0];
function measure(pts: readonly XZ[]) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], x = p[0], z = p[1];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  box[0] = x0; box[1] = z0; box[2] = x1; box[3] = z1;
  return x1 >= x0;
}
export function area(r: readonly XZ[]) {
  let s = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return s / 2;
}

export class MapGeo {
  readonly bounds: Bounds;
  readonly cells: Cell[] = [];
  ready = false;
  private job: Generator<void>;
  private index = new Map<number, Cell>();

  constructor(d: Partial<WorldData>) {
    this.bounds = d.manifest?.bounds ?? { minX: -1e5, minZ: -1e5, maxX: 1e5, maxZ: 1e5 };
    this.job = this.sort(d);
  }

  work(until = Infinity) {
    while (!this.ready) {
      if (this.job.next().done) { this.ready = true; this.index.clear(); }
      else if (performance.now() > until) return false;
    }
    return true;
  }

  private cell(): Cell {
    const [x0, z0, x1, z1] = box, key = (Math.floor((x0 + x1) / 2 / CELL) + 2048) * 4096 + Math.floor((z0 + z1) / 2 / CELL) + 2048;
    let c = this.index.get(key);
    if (!c) { this.index.set(key, (c = { x0, z0, x1, z1, patches: [], water: [], strips: [], blocks: [] })); this.cells.push(c); }
    else { if (x0 < c.x0) c.x0 = x0; if (z0 < c.z0) c.z0 = z0; if (x1 > c.x1) c.x1 = x1; if (z1 > c.z1) c.z1 = z1; }
    return c;
  }

  private *sort(d: Partial<WorldData>): Generator<void> {
    let n = 0;
    for (const a of d.areas ?? []) {
      if (!ok(a.polygon)) continue;
      const ground = groundOf(a);
      if (!ground || !measure(a.polygon[0])) continue;
      const c = this.cell();
      if (ground === 'water') c.water.push(a);
      else c.patches.push({ a, ground, size: ground === 'pitch' || ground === 'court' || ground === 'sand' ? 0 : Math.abs(area(a.polygon[0])) });
      if (++n % 200 === 0) yield;
    }
    for (const c of this.cells) c.patches.sort((p, q) => q.size - p.size);
    yield;
    for (const r of d.roads ?? []) {
      if (!r.points || r.points.length < 2 || !measure(r.points)) continue;
      this.cell().strips.push({ r, way: wayOf(r) });
      if (++n % 600 === 0) yield;
    }
    for (const b of d.buildings ?? []) {
      if (!ok(b.polygon) || !measure(b.polygon[0])) continue;
      this.cell().blocks.push(b);
      if (++n % 400 === 0) yield;
    }
  }

  near(x0: number, z0: number, x1: number, z1: number): Cell[] {
    const out: Cell[] = [];
    for (const c of this.cells) if (c.x1 > x0 && c.x0 < x1 && c.z1 > z0 && c.z0 < z1) out.push(c);
    return out;
  }
}
