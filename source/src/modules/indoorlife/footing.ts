import type { Polygon, XZ } from '../../core/data.ts';
import { boundsOf } from '../../core/geo.ts';
import type { AuthoredSurvey, SurveyGrid } from '../interiors/api.ts';
import { finish, Walks } from './grid.ts';
import { Flood, K, Layers, spread } from './people-pfloor/raster.ts';

export type Solid = NonNullable<ReturnType<AuthoredSurvey['solid']>>;
type Seed = { at: XZ; y: number };

export class Footing {
  readonly W: Walks;
  readonly y: Float32Array;
  private slot: Int32Array; private no: Uint8Array; private ob: Float32Array;

  constructor(W: Walks, y: Float32Array, slot: Int32Array, no: Uint8Array, ob: Float32Array) { this.W = W; this.y = y; this.slot = slot; this.no = no; this.ob = ob; }

  walled(k: number, lo: number, hi: number) {
    if (k < 0) return true;
    const s = this.slot[k] - 1;
    if (s >= 0) for (let i = s * K * 2, end = i + this.no[s] * 2; i < end; i += 2) if (this.ob[i] < lo && this.ob[i + 1] > hi) return true;
    return false;
  }

  static of(rooms: Polygon[], seeds: Seed[], solid: Solid, low: number, high: number) { return finish(Footing.build(rooms, seeds, solid, low, high)); }

  heightAt(p: XZ, dflt: number) {
    const k = this.W.idx(p[0], p[1]);
    if (k >= 0 && this.y[k] === this.y[k]) return this.y[k];
    const n = this.W.near(p, 1.5);
    return n < 0 ? dflt : this.y[n];
  }

  static *build(rooms: Polygon[], seeds: Seed[], solid: Solid, low: number, high: number): Generator<void, Footing> {
    const b = boundsOf([...rooms.flatMap((r) => r[0]), ...seeds.map((s) => s.at)]);
    const cell = Math.max(0.25, Math.sqrt(((b.maxX - b.minX + 6) * (b.maxZ - b.minZ + 6)) / 60000));
    const margin = 3, x0 = b.minX - margin, z0 = b.minZ - margin, w = Math.ceil((b.maxX - x0 + margin) / cell), h = Math.ceil((b.maxZ - z0 + margin) / cell), n = w * h;
    const zone = new Int16Array(n).fill(-1);
    for (let r = rooms.length - 1; r >= 0; r--) fill(rooms[r], r, zone, x0, z0, cell, w, h);
    if (rooms.length) spread(zone, w, h, Math.ceil(2 / cell));
    yield;

    const L = new Layers(zone, w, h, x0, z0, cell, low, high);
    yield;
    for (const { v, i: ix } of solid.meshes) for (let t = L.mesh(v, ix, 0); t + 2 < ix.length; t = L.mesh(v, ix, t)) yield;
    for (const { c, s, yaw } of solid.boxes) L.box(c, s, yaw);
    yield;

    const F = new Flood(L), { y, reach: reachOf, block } = F;
    for (const s of seeds) {
      F.seed(s.at, s.y);
      while (F.run()) yield;
    }
    const { slot, no, ob } = L.kept();
    yield;
    const grid: SurveyGrid = { origin: [x0, z0], yaw: 0, cell, w, h, room: zone, block, reach: reachOf };
    const W = Walks.later(grid, Math.max(1, rooms.length));
    while (!W.work(1.5)) yield;
    return new Footing(W, y, slot, no, ob);
  }
}

function fill(p: Polygon, r: number, out: Int16Array, x0: number, z0: number, cell: number, w: number, h: number) {
  const b = boundsOf(p[0]), xs: number[] = [];
  for (let j = Math.max(0, Math.floor((b.minZ - z0) / cell)); j <= Math.min(h - 1, Math.floor((b.maxZ - z0) / cell)); j++) {
    const z = z0 + (j + 0.5) * cell;
    xs.length = 0;
    for (const ring of p) for (let i = 0, m = ring.length - 1; i < ring.length; m = i++) {
      const a = ring[i], c = ring[m];
      if ((a[1] > z) !== (c[1] > z)) xs.push(a[0] + ((c[0] - a[0]) * (z - a[1])) / (c[1] - a[1]));
    }
    xs.sort((m, q) => m - q);
    for (let e = 0; e + 1 < xs.length; e += 2) for (let i = Math.max(0, Math.ceil((xs[e] - x0) / cell - 0.5)); i < w && x0 + (i + 0.5) * cell <= xs[e + 1]; i++) out[j * w + i] = r;
  }
}
