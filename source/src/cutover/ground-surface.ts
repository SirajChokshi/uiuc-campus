import type { TerrainGrid } from '../core/data.ts';
import { Terrain } from '../modules/world/terrain.ts';
import { BakedCuts, type CutData } from './ground-cuts.ts';
import { FixCells, KEEP, OPEN, ROAD } from './ground-fix.ts';
import type { Joined } from './ground-join.ts';
import { MM, VectorGround } from './ground-vector.ts';

export interface SurfaceHead { keys: string[]; terrain: Omit<TerrainGrid, 'heights'>; frame: [number, number, number, number]; cuts?: CutData }
export const FLOWS = 1, STILL = 2, POOL = 3;

export class BakedSurface {
  readonly t: Terrain;
  readonly keys: string[];
  readonly base: VectorGround;
  readonly fix: FixCells;
  readonly water: FixCells | null;
  readonly sunk: FixCells | null;
  readonly cuts: BakedCuts | null;
  y = 0.5; key = 0; road = false; open = false;
  private cutKeys: number[];

  constructor({ all: p, fix, wet, sunk }: Joined) {
    const H = p.head as unknown as SurfaceHead, c = p.cols, [x0, z0, w, d] = H.frame;
    this.keys = H.keys;
    this.t = new Terrain({ ...H.terrain, heights: Array.from(c.terrain, (v) => v / MM) });
    this.base = new VectorGround(p, this.t);
    this.fix = new FixCells(x0, z0, w, d, fix);
    this.water = wet.length ? new FixCells(x0, z0, w, d, wet) : null;
    this.sunk = sunk.length ? new FixCells(x0, z0, w, d, sunk) : null;
    this.cuts = H.cuts ? new BakedCuts(H.cuts) : null;
    this.cutKeys = this.cuts ? this.cuts.keys.map((k) => H.keys.indexOf(k)) : [];
  }
  get bytes() { return this.t.h.byteLength + this.base.bytes + this.fix.bytes + (this.water?.bytes ?? 0) + (this.sunk?.bytes ?? 0); }

  plain(x: number, z: number, near?: number) {
    const C = this.cuts, B = this.base;
    if (C && C.probe(x, z)) { this.y = C.y; this.key = this.cutKeys[C.n]; this.road = false; this.open = true; B.layered = false; return this.y; }
    this.y = B.at(x, z, near); this.key = B.key; this.road = B.road; this.open = !B.way;
    return this.y;
  }

  at(x: number, z: number, near?: number) {
    const F = this.fix, c = F.find(x, z);
    if (c >= 0) {
      const g = this.t.at(x, z), h = F.pick(c, x, z, g, near), k = F.key;
      if (k !== KEEP) { this.y = g + h; this.key = k & 63; this.road = (k & ROAD) !== 0; this.open = (k & OPEN) !== 0; return this.y; }
    }
    return this.plain(x, z, near);
  }

  private covered(x: number, z: number, near?: number) {
    const W = this.water, c = W ? W.find(x, z) : -1;
    if (c < 0) return -1;
    const level = W!.read(c, 0, x, z);
    if (W!.key === KEEP) return -1;
    if (near !== undefined && this.y - near > 1.5 && near <= level + 0.04) return level - near < 4 ? c : -1;
    return this.open && this.y <= level + 0.04 && level - this.y < 4 ? c : -1;
  }

  floorAt(x: number, z: number) {
    if (this.cuts?.probe(x, z)) return this.cuts.y;
    const F = this.sunk, c = F ? F.find(x, z) : -1;
    if (c < 0) return NaN;
    const h = F!.read(c, 0, x, z);
    return F!.key === KEEP ? NaN : this.t.at(x, z) + h;
  }

  groundY(x: number, z: number, near?: number) { return this.at(x, z, near); }
  surfaceAt(x: number, z: number, near?: number) {
    this.at(x, z, near);
    return this.water && this.covered(x, z, near) >= 0 ? 'water' : this.keys[this.key];
  }
  concreteRoadAt(x: number, z: number, near?: number) { this.at(x, z, near); return this.road; }
  channelAt(x: number, z: number, near?: number) {
    const W = this.water;
    if (!W || W.find(x, z) < 0) return null;
    this.at(x, z, near);
    const c = this.covered(x, z, near);
    if (c < 0) return null;
    const level = W.read(c, 0, x, z), kind = W.key;
    return { level, depth: W.read(c, 1, x, z), still: kind !== FLOWS, pool: kind === POOL };
  }
}
