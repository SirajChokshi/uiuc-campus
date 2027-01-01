import type { Road, XZ } from '../../../../core/data.ts';
import type { Geo } from '../../../../core/geo.ts';
import type { RoadGraph } from '../../graph.ts';
import { isCarRoad } from '../../sites.ts';

const CELL = 32;
const cellOf = (x: number, z: number) => (Math.floor(x / CELL) + 4096) * 8192 + Math.floor(z / CELL) + 4096;
const street = (r: Road) => isCarRoad(r) && r.kind !== 'service';

export interface Inbound { len: Map<number, number>; next: Map<number, number> }

export class Flow {
  private g: RoadGraph; private geo: Geo;
  private near = new Set<number>();
  private known = new Map<number, boolean>();
  private n: number;

  constructor(g: RoadGraph, geo: Geo) {
    this.g = g; this.geo = geo; this.n = g.nodes.length;
    for (const r of geo.world.roads ?? []) {
      if (!r.oneway || !isCarRoad(r)) continue;
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1], b = r.points[i], steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL / 2)) || 1;
        for (let k = 0; k <= steps; k++) {
          const x = a[0] + ((b[0] - a[0]) * k) / steps, z = a[1] + ((b[1] - a[1]) * k) / steps;
          for (const u of [-4, 4]) for (const v of [-4, 4]) this.near.add(cellOf(x + u, z + v));
        }
      }
    }
  }

  against(p: XZ, dx: number, dz: number): boolean {
    if (!this.near.has(cellOf(p[0], p[1]))) return false;
    const all = this.geo.roadsNear(p[0], p[1], 3.5, isCarRoad).filter((h) => Math.abs(h.dx * dx + h.dz * dz) > 0.8);
    const hits = all.some((h) => street(h.road)) ? all.filter((h) => street(h.road)) : all;
    return hits.length > 0 && hits.every((h) => h.dist > hits[0].dist + 0.5 || (!!h.road.oneway && h.dx * dx + h.dz * dz < 0));
  }

  againstWay(a: XZ, b: XZ): boolean {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return l > 0.01 && this.against([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], (b[0] - a[0]) / l, (b[1] - a[1]) / l);
  }

  allows(a: number, b: number): boolean {
    const k = a * this.n + b;
    let ok = this.known.get(k);
    if (ok === undefined) this.known.set(k, (ok = !this.againstWay(this.g.nodes[a].at, this.g.nodes[b].at)));
    return ok;
  }

  allowsBack(pts: readonly XZ[]): boolean {
    for (let i = pts.length - 1; i > 0; i--) if (this.againstWay(pts[i], pts[i - 1])) return false;
    return true;
  }

  inbound(goal: number, limit: number): Inbound {
    const nodes = this.g.nodes, len = new Map<number, number>([[goal, 0]]), next = new Map<number, number>(), cost = new Map<number, number>([[goal, 0]]);
    const heap: [number, number][] = [[0, goal]];
    const swap = (i: number, j: number) => { const t = heap[i]; heap[i] = heap[j]; heap[j] = t; };
    while (heap.length) {
      const [c, i] = heap[0], last = heap.pop()!;
      if (heap.length) {
        heap[0] = last;
        for (let k = 0; ;) {
          let m = k;
          for (const s of [2 * k + 1, 2 * k + 2]) if (s < heap.length && heap[s][0] < heap[m][0]) m = s;
          if (m === k) break;
          swap(k, m); k = m;
        }
      }
      if (c > cost.get(i)!) continue;
      for (const e of nodes[i].edges) {
        const nl = len.get(i)! + e.len, nc = c + e.cost;
        if (nl > limit || nc >= (cost.get(e.to) ?? Infinity) || !this.allows(e.to, i)) continue;
        cost.set(e.to, nc); len.set(e.to, nl); next.set(e.to, i);
        heap.push([nc, e.to]);
        for (let k = heap.length - 1; k > 0 && heap[(k - 1) >> 1][0] > nc; k = (k - 1) >> 1) swap(k, (k - 1) >> 1);
      }
    }
    return { len, next };
  }
}

const flows = new WeakMap<RoadGraph, Flow>();
export function flowOf(g: RoadGraph, geo: Geo): Flow {
  let f = flows.get(g);
  if (!f) flows.set(g, (f = new Flow(g, geo)));
  return f;
}
