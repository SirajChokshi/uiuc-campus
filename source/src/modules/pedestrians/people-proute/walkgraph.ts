import type { NetHit, WalkNet, WEdge, WNode } from '../network.ts';
import { Heap } from './lattice.ts';

export interface Scratch { g: Float64Array; h: Float64Array; prev: Int32Array; via: Int32Array; mark: Uint32Array; goal: Float32Array; goalAt: Int32Array; stamp: number; heap: Heap }
export const scratch = (N: number): Scratch => ({ g: new Float64Array(N), h: new Float64Array(N), prev: new Int32Array(N), via: new Int32Array(N), mark: new Uint32Array(N), goal: new Float32Array(N), goalAt: new Int32Array(N), stamp: 0, heap: new Heap() });

export function edgeCost(e: WEdge, len: number) {
  if (e.kind === 'crossing') return len * 1.3 + (e.cross?.diagonal ? 40 : 8);
  if (e.kind === 'steps') return len * 1.5;
  if (e.kind === 'cycle') return len * 1.3;
  return len;
}

export class Parts {
  readonly comp: Int32Array;
  readonly size: number[] = [];
  readonly edges: number;
  private nodes: WNode[];
  private stack: WNode[] = [];
  private next = 0;
  private len = 0;
  constructor(net: WalkNet) { this.nodes = net.nodes; this.edges = net.edges.length; this.comp = new Int32Array(net.nodes.length).fill(-1); }

  advance(budget = Infinity) {
    const { nodes, comp, stack, size } = this;
    for (;;) {
      if (!stack.length) {
        while (this.next < nodes.length && (comp[this.next] >= 0 || !nodes[this.next].edges.length)) this.next++;
        if (this.next >= nodes.length) return true;
        comp[this.next] = size.length; stack.push(nodes[this.next]); this.len = 0;
      }
      const c = size.length;
      let len = this.len;
      while (stack.length) {
        if (budget-- <= 0) { this.len = len; return false; }
        const m = stack.pop()!, list = m.edges;
        for (let i = 0; i < list.length; i++) {
          const e = list[i];
          len += e.len / 2;
          const o = e.a === m ? e.b : e.a;
          if (comp[o.id] < 0) { comp[o.id] = c; stack.push(o); }
        }
      }
      size.push(len);
    }
  }
}

export class WalkGraph {
  readonly first: Int32Array; readonly end: Int32Array;
  readonly to: Int32Array; readonly edge: Int32Array; readonly cost: Float64Array; readonly obj: WEdge[];
  readonly x: Float64Array; readonly z: Float64Array;
  readonly linked: Uint8Array;
  private nodes: WNode[];
  private used = 0;
  constructor(net: WalkNet) {
    const N = net.nodes.length, M = (net.edges.length + net.pending.length) * 2;
    this.nodes = net.nodes;
    this.first = new Int32Array(N).fill(-1); this.end = new Int32Array(N);
    this.to = new Int32Array(M); this.edge = new Int32Array(M); this.cost = new Float64Array(M); this.obj = new Array(M);
    this.x = new Float64Array(N).fill(NaN); this.z = new Float64Array(N);
    this.linked = new Uint8Array(N);
  }
  fill(id: number) {
    const n = this.nodes[id], list = n.edges, a = this.used;
    for (let i = 0; i < list.length; i++) {
      const e = list[i], k = a + i;
      this.to[k] = (e.a === n ? e.b : e.a).id; this.edge[k] = e.id; this.cost[k] = edgeCost(e, e.len); this.obj[k] = e;
    }
    this.used = this.end[id] = a + list.length;
    return (this.first[id] = a);
  }
}

export class WalkSearch {
  best: number; bn = -1; bj: number;
  private st: number;
  private k = 1;
  private nodes: WNode[]; private mem: Scratch; private G: WalkGraph;
  private bx: number; private bz: number; private slack: number; private slack2: number;
  private shun: Set<WEdge> | undefined;
  private links: Map<number, { to: WNode; cost: number }[]> | null;

  constructor(nodes: WNode[], G: WalkGraph, mem: Scratch, bx: number, bz: number, slack: number, best: number, bj: number, shun: Set<WEdge> | undefined, links: Map<number, { to: WNode; cost: number }[]>) {
    this.nodes = nodes; this.G = G; this.mem = mem; this.bx = bx; this.bz = bz; this.slack = slack; this.best = best; this.bj = bj; this.shun = shun;
    this.slack2 = slack > 0.01 ? (slack - 0.01) * (slack - 0.01) : -1;
    this.links = links.size > 0 ? links : null;
    this.st = mem.stamp += 2;
    mem.heap.clear();
  }

  private touch(id: number) {
    const { g, h, prev, mark, goal } = this.mem, { x, z } = this.G;
    let nx = x[id];
    if (nx !== nx) { const n = this.nodes[id]; nx = x[id] = n.x; z[id] = n.z; }
    const dx = nx - this.bx, dz = z[id] - this.bz;
    mark[id] = this.st; g[id] = Infinity; goal[id] = Infinity; prev[id] = -1;
    h[id] = dx * dx + dz * dz < this.slack2 ? 0 : Math.max(0, Math.hypot(dx, dz) - this.slack);
  }

  aim(id: number, c: number, j: number) {
    const m = this.mem;
    if (m.mark[id] !== this.st) this.touch(id);
    if (c < m.goal[id]) { m.goal[id] = c; m.goalAt[id] = j; }
  }

  start(id: number, c: number, i: number) {
    const m = this.mem;
    if (m.mark[id] !== this.st) this.touch(id);
    if (c < m.g[id]) { m.g[id] = c; m.prev[id] = -1; m.via[id] = i; m.heap.push(id, c + m.h[id]); }
  }

  run() {
    const { g, h, prev, via, mark, goal, goalAt, heap } = this.mem, { st, shun, links, G } = this, { first, end, to, edge, cost, obj, linked } = G;
    while (heap.size) {
      if ((this.k++ & 255) === 0) return true;
      const f = heap.top(), id = heap.pop(), here = g[id];
      if (f >= this.best) return false;
      if (f > here + h[id] + 0.05) continue;
      if (here + goal[id] < this.best) { this.best = here + goal[id]; this.bn = id; this.bj = goalAt[id]; }
      let q = first[id];
      if (q < 0) q = G.fill(id);
      for (const stop = end[id]; q < stop; q++) {
        const o = to[q];
        let w = cost[q];
        if (mark[o] !== st) this.touch(o);
        else if (here + w >= g[o]) continue;
        const e = obj[q];
        if (e.corridor?.shut || e.clipped) w += 60;
        if (shun !== undefined && shun.has(e)) w += 400;
        const c = here + w;
        if (c < g[o]) { g[o] = c; prev[o] = id; via[o] = edge[q]; heap.push(o, c + h[o]); }
      }
      if (links !== null && linked[id]) {
        const l = links.get(id);
        if (l) for (let k = 0; k < l.length; k++) {
          const o = l[k].to.id, c = here + l[k].cost;
          if (mark[o] !== st) this.touch(o);
          if (c < g[o]) { g[o] = c; prev[o] = id; via[o] = -1 - k; heap.push(o, c + h[o]); }
        }
      }
    }
    return false;
  }
}

export function nearest(net: WalkNet, x: number, z: number, r: number, filter?: (e: WEdge) => boolean): NetHit | null {
  for (let s = 24; s < r * 0.6; s *= 3) {
    const h = net.nearest(x, z, s, filter);
    if (h) return h;
  }
  return net.nearest(x, z, r, filter);
}
