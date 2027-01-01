import type { Road } from '../../../core/data.ts';
import { boundsOf, SpatialHash } from '../../../core/geo.ts';
import { Heap, type Nav } from './nav.ts';

export class Access {
  private x: number[] = [];
  private z: number[] = [];
  private adj: number[][] = [];
  private roads = new SpatialHash<Road>(200);
  private built = new Set<Road>();
  private filled = new Set<string>();
  private ids = new Map<string, number>();
  private grid = new SpatialHash<number>(40);
  private door = new Map<number, boolean>();
  private nav: Nav;
  private cls: number;

  constructor(roads: Road[], nav: Nav, cls: number) {
    this.nav = nav; this.cls = cls;
    for (const r of roads) {
      if (r.kind !== 'service' || r.points.length < 2 || r.tunnel || r.bridge) continue;
      const t = r.tags;
      if (t && (t.access === 'no' || t.service === 'drive-through' || t.indoor === 'yes')) continue;
      this.roads.insert(r, boundsOf(r.points));
    }
  }

  private fill(x: number, z: number) {
    const key = `${Math.floor(x / 100)},${Math.floor(z / 100)}`;
    if (this.filled.has(key)) return;
    this.filled.add(key);
    for (const r of this.roads.query(x, z, 300)) {
      if (this.built.has(r)) continue;
      this.built.add(r);
      let prev = -1;
      for (let i = 0; i < r.points.length; i++) {
        const [x, z] = r.points[i];
        if (prev >= 0) {
          const px = this.x[prev], pz = this.z[prev], n = Math.ceil(Math.hypot(x - px, z - pz) / 8);
          for (let k = 1; k < n; k++) { const m = this.node(px + ((x - px) * k) / n, pz + ((z - pz) * k) / n); this.link(prev, m); prev = m; }
        }
        const id = this.node(x, z);
        if (prev >= 0 && prev !== id) this.link(prev, id);
        prev = id;
      }
    }
  }

  private node(x: number, z: number) {
    const key = `${Math.round(x)}:${Math.round(z)}`;
    let i = this.ids.get(key);
    if (i === undefined) {
      i = this.x.length; this.ids.set(key, i); this.x.push(x); this.z.push(z); this.adj.push([]);
      this.grid.insert(i, { minX: x, minZ: z, maxX: x, maxZ: z });
    }
    return i;
  }
  private link(a: number, b: number) { if (!this.adj[a].includes(b)) { this.adj[a].push(b); this.adj[b].push(a); } }

  private isDoor(i: number) {
    let d = this.door.get(i);
    if (d === undefined) {
      const s = this.nav.spots(this.x[i], this.z[i], this.cls, 8).find((q) => this.nav.inCore(q.leg, this.cls));
      this.door.set(i, (d = !!s));
    }
    return d;
  }

  exit(x: number, z: number, clear: (ax: number, az: number, bx: number, bz: number) => boolean): number[] | null {
    this.fill(x, z);
    const heap = new Heap(), g = new Map<number, number>(), from = new Map<number, number>();
    const near = this.grid.query(x, z, 22).map((i) => [Math.hypot(this.x[i] - x, this.z[i] - z), i]).filter(([d]) => d < 22).sort((a, b) => a[0] - b[0]);
    let first = Infinity;
    for (const [d, i] of near.slice(0, 6)) {
      if (d > first + 6) break;
      if (!clear(x, z, this.x[i], this.z[i])) continue;
      first = Math.min(first, d);
      g.set(i, d * 1.5); from.set(i, -1); heap.push(d * 1.5, i);
    }
    let work = 0;
    while (heap.size && work++ < 600) {
      const cost = heap.k[0], i = heap.pop();
      if (cost > g.get(i)! + 1e-6 || cost > 280) continue;
      if (this.isDoor(i)) {
        const chain: number[] = [];
        for (let c = i; c >= 0; c = from.get(c)!) chain.push(c);
        const out = [x, z];
        for (let k = chain.length - 1; k >= 0; k--) out.push(this.x[chain[k]], this.z[chain[k]]);
        return out;
      }
      for (const j of this.adj[i]) {
        const c = cost + Math.hypot(this.x[j] - this.x[i], this.z[j] - this.z[i]);
        if (c < (g.get(j) ?? Infinity)) { g.set(j, c); from.set(j, i); heap.push(c, j); }
      }
    }
    return null;
  }
}
