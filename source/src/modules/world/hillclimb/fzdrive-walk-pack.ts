import type { Road, XZ } from '../../../core/data.ts';
import { Graph, type GNode } from '../graph.ts';
import { Router } from '../route.ts';

export const CELL = 32;
export const CLS = ['drive', 'walk', 'rail'] as const;

export interface WalkNet {
  at: Float64Array;
  first: Int32Array; adj: Int32Array;
  a: Int32Array; b: Int32Array; road: Int32Array; cls: Uint8Array; from: Int32Array;
  hw: Float64Array;
  pts: Float64Array;
  cost: Float64Array; comp: Int32Array; compSize: number[]; minCost: number;
  cellI: Int32Array; cellJ: Int32Array; cellAt: Int32Array; segE: Int32Array; segK: Int32Array;
}

const TAGS = ['layer', 'junction', 'oneway', 'inferred', 'foot'];
const WORDS = 5 + TAGS.length, NUMS = 5;

export interface Roads { words: (string | undefined)[]; w: Int32Array; n: Float64Array; from: Int32Array; pts: Float64Array }

export class RoadPacker {
  private roads: Road[]; private dict = new Map<unknown, number>(); private out: Roads; private k = 0; at = 0;
  constructor(roads: Road[]) {
    this.roads = roads;
    let total = 0;
    for (const r of roads) total += r?.points?.length ?? 0;
    const R = roads.length;
    this.out = { words: [undefined], w: new Int32Array(R * WORDS), n: new Float64Array(R * NUMS), from: new Int32Array(R + 1), pts: new Float64Array(total * 2) };
    this.dict.set(undefined, 0);
  }
  private word(v: unknown) {
    let i = this.dict.get(v);
    if (i === undefined) { i = this.out.words.length; this.out.words.push(v as string); this.dict.set(v, i); }
    return i;
  }
  step(count: number) {
    const { w, n, from, pts } = this.out, end = Math.min(this.roads.length, this.at + count);
    for (; this.at < end; this.at++) {
      const i = this.at, r = this.roads[i], o = i * WORDS, q = i * NUMS;
      if (r?.points) {
        w[o] = this.word(r.id); w[o + 1] = this.word(r.name); w[o + 2] = this.word(r.kind); w[o + 3] = this.word(r.from); w[o + 4] = this.word(r.to);
        if (r.tags) for (let t = 0; t < TAGS.length; t++) w[o + 5 + t] = this.word(r.tags[TAGS[t]]);
        n[q] = r.width ?? NaN; n[q + 1] = r.lanes ?? NaN; n[q + 2] = r.layer ?? NaN;
        n[q + 3] = (r.oneway ? 1 : 0) | (r.bridge ? 2 : 0) | (r.tunnel ? 4 : 0);
        n[q + 4] = r.sidewalk === 'both' || r.sidewalk === 'left' || r.sidewalk === 'right' ? 1 : r.sidewalk === 'none' ? 2 : 0;
        for (const p of r.points) { pts[this.k * 2] = p[0]; pts[this.k * 2 + 1] = p[1]; this.k++; }
      }
      from[i + 1] = this.k;
    }
    return this.at >= this.roads.length;
  }
  get done() { return this.out; }
}

export function unpackRoads({ words, w, n, from, pts }: Roads): Road[] {
  const out: Road[] = [];
  for (let i = 0; i + 1 < from.length; i++) {
    const o = i * WORDS, q = i * NUMS, points: XZ[] = [], tags: Record<string, string> = {}, f = n[q + 3];
    for (let k = from[i]; k < from[i + 1]; k++) points.push([pts[k * 2], pts[k * 2 + 1]]);
    for (let t = 0; t < TAGS.length; t++) if (w[o + 5 + t]) tags[TAGS[t]] = words[w[o + 5 + t]]!;
    out.push({ id: words[w[o]]!, name: words[w[o + 1]], kind: words[w[o + 2]] as Road['kind'], from: words[w[o + 3]], to: words[w[o + 4]], points, tags,
      width: n[q], lanes: n[q + 1], speedLimit: 0, layer: Number.isNaN(n[q + 2]) ? undefined : n[q + 2],
      oneway: !!(f & 1), bridge: !!(f & 2), tunnel: !!(f & 4), sidewalk: n[q + 4] === 1 ? 'both' : n[q + 4] === 2 ? 'none' : undefined });
  }
  return out;
}

export function packWalk(roads: Road[]): WalkNet {
  const g = new Graph(roads, true), R = new Router(g, 'walk');
  const src = new Map<Road, number>(); roads.forEach((r, i) => { if (r && !src.has(r)) src.set(r, i); });
  const N = g.nodes.length, E = g.edges.length;
  const at = new Float64Array(N * 2), first = new Int32Array(N + 1);
  g.nodes.forEach((n: GNode, i) => { at[i * 2] = n.x; at[i * 2 + 1] = n.z; first[i + 1] = first[i] + n.edges.length; });
  const adj = new Int32Array(first[N]);
  g.nodes.forEach((n, i) => n.edges.forEach((e, k) => { adj[first[i] + k] = e.i; }));
  const a = new Int32Array(E), b = new Int32Array(E), road = new Int32Array(E), cls = new Uint8Array(E), from = new Int32Array(E + 1), hw = new Float64Array(E);
  g.edges.forEach((e, i) => { a[i] = e.a.i; b[i] = e.b.i; road[i] = src.get(e.road)!; cls[i] = CLS.indexOf(e.cls); hw[i] = e.hw; from[i + 1] = from[i] + e.line.p.length; });
  const pts = new Float64Array(from[E] * 2);
  g.edges.forEach((e, i) => e.line.p.forEach((p, k) => { pts[(from[i] + k) * 2] = p[0]; pts[(from[i] + k) * 2 + 1] = p[1]; }));
  const cells = [...g.segs.cells], C = cells.length;
  const cellI = new Int32Array(C), cellJ = new Int32Array(C), cellAt = new Int32Array(C + 1);
  cells.forEach(([key, l], c) => { cellI[c] = Math.floor(key / 16384) - 8192; cellJ[c] = (key % 16384) - 8192; cellAt[c + 1] = cellAt[c] + l.length; });
  const segE = new Int32Array(cellAt[C]), segK = new Int32Array(cellAt[C]);
  cells.forEach(([, l], c) => l.forEach((s, k) => { segE[cellAt[c] + k] = s.e.i; segK[cellAt[c] + k] = s.k; }));
  return { at, first, adj, a, b, road, cls, from, hw, pts, cost: R.cost, comp: R.comp, compSize: R.compSize, minCost: R.minCost, cellI, cellJ, cellAt, segE, segK };
}

export const walkBuffers = (w: WalkNet | Roads) => Object.values(w).filter((v) => ArrayBuffer.isView(v)).map((v) => (v as Float64Array).buffer as ArrayBuffer);
