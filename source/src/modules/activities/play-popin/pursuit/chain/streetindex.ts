import type { Road } from '../../../../../core/data.ts';
import type { RoadHit } from '../../../../../core/geo.ts';

const FINE = 24, COARSE = 96;
const key = (i: number, j: number) => (i + 4096) * 8192 + (j + 4096);

interface Hit extends RoadHit { order: number; k: number; at: number }

export class StreetIndex {
  private roads: Road[];
  private f: Float64Array;
  private road: Int32Array; private seg: Int32Array;
  private first: Int32Array;
  private slot: Map<Road, number> = new Map();
  private cells = new Map<number, number[]>();
  private stamp: Uint32Array; private gen = 0;
  private best: (Hit | undefined)[]; private bestGen: Uint32Array;

  constructor(roads: Road[]) {
    this.roads = roads;
    let n = 0;
    for (const r of roads) n += r.points.length - 1;
    this.f = new Float64Array(n * 5); this.road = new Int32Array(n); this.seg = new Int32Array(n); this.stamp = new Uint32Array(n);
    this.first = new Int32Array(roads.length + 1); this.best = new Array(roads.length); this.bestGen = new Uint32Array(roads.length);
    let k = 0;
    for (let i = 0; i < roads.length; i++) {
      const pts = roads[i].points;
      this.slot.set(roads[i], i); this.first[i] = k;
      for (let s = 0; s < pts.length - 1; s++, k++) {
        const a = pts[s], b = pts[s + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-6, o = k * 5;
        this.road[k] = i; this.seg[k] = s;
        this.f[o] = a[0]; this.f[o + 1] = a[1]; this.f[o + 2] = (b[0] - a[0]) / len; this.f[o + 3] = (b[1] - a[1]) / len; this.f[o + 4] = len;
        const i1 = Math.floor(Math.max(a[0], b[0]) / COARSE), j1 = Math.floor(Math.max(a[1], b[1]) / COARSE);
        for (let c = Math.floor(Math.min(a[0], b[0]) / COARSE); c <= i1; c++) for (let q = Math.floor(Math.min(a[1], b[1]) / COARSE); q <= j1; q++) {
          const id = key(c, q), l = this.cells.get(id);
          if (l) l.push(k); else this.cells.set(id, [k]);
        }
      }
    }
    this.first[roads.length] = k;
  }

  near(x: number, z: number, r: number, only?: Iterable<Road>): RoadHit[] {
    const out: Hit[] = [];
    if (!(r >= 0) || !Number.isFinite(x + z)) return out;
    const gen = ++this.gen, f = this.f, l2 = r * r * (1 + 1e-9) + 1e-12;
    const c0 = Math.floor((x - r) / FINE), r0 = Math.floor((z - r) / FINE), span = Math.floor((z + r) / FINE) - r0 + 1;
    const visit = (k: number) => {
      const o = k * 5, ax = f[o], az = f[o + 1], dx = f[o + 2], dz = f[o + 3], len = f[o + 4];
      let t = (x - ax) * dx + (z - az) * dz;
      t = t < 0 ? 0 : t > len ? len : t;
      const px = ax + dx * t, pz = az + dz * t;
      if ((x - px) * (x - px) + (z - pz) * (z - pz) > l2) return;
      const d = Math.hypot(x - px, z - pz);
      if (d > r) return;
      const i = this.road[k], road = this.roads[i], s = this.seg[k], a = road.points[s], b = road.points[s + 1];
      const order = (Math.max(c0, Math.floor(Math.min(a[0], b[0]) / FINE)) - c0) * span + Math.max(r0, Math.floor(Math.min(a[1], b[1]) / FINE)) - r0;
      if (this.bestGen[i] !== gen) {
        this.bestGen[i] = gen;
        out.push((this.best[i] = { road, seg: s, x: px, z: pz, dist: d, dx, dz, order, k, at: order }));
        return;
      }
      const h = this.best[i]!;
      if (d < h.dist || (d === h.dist && (order < h.at || (order === h.at && s < h.seg)))) { h.x = px; h.z = pz; h.dist = d; h.seg = s; h.dx = dx; h.dz = dz; h.at = order; }
      if (order < h.order || (order === h.order && k < h.k)) { h.order = order; h.k = k; }
    };
    if (only) {
      for (const road of only) { const i = this.slot.get(road); if (i !== undefined) for (let k = this.first[i]; k < this.first[i + 1]; k++) visit(k); }
    } else {
      const i1 = Math.floor((x + r) / COARSE), j1 = Math.floor((z + r) / COARSE);
      for (let c = Math.floor((x - r) / COARSE); c <= i1; c++) for (let q = Math.floor((z - r) / COARSE); q <= j1; q++) {
        const l = this.cells.get(key(c, q));
        if (l) for (let m = 0; m < l.length; m++) { const k = l[m]; if (this.stamp[k] !== gen) { this.stamp[k] = gen; visit(k); } }
      }
    }
    for (const h of out) this.best[this.slot.get(h.road)!] = undefined;
    return out.length > 1 ? out.sort((a, b) => a.dist - b.dist || a.order - b.order || a.k - b.k) : out;
  }
}
