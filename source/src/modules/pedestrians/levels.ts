import type { Road } from '../../core/data.ts';
import { widened } from './nbridge1/widened.ts';
import { isBridge, type WalkNet, type WEdge, type WNode } from './network.ts';
import { Grid, type Sample } from './util.ts';

export type Ground = (x: number, z: number, nearY: number) => number;
export const LOWEST = -1e4, HIGHEST = 1e4;

const REACH = 110, STEP = 1, JUMP = 1.4;

export class Levels {
  private ground: Ground;
  private net: WalkNet;
  private sites: [number, number, number, number][] = [];
  private zone = new Grid<true>(32);
  private q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
  private job: Generator<void> | null = null;

  constructor(roads: Road[], net: WalkNet, ground: Ground) {
    this.net = net; this.ground = ground;
    for (const r of roads ?? []) if (r.points?.length >= 2 && isBridge(r))
      for (let i = 1; i < r.points.length; i++) this.sites.push([r.points[i - 1][0], r.points[i - 1][1], r.points[i][0], r.points[i][1]]);
  }

  survey(x: number, z: number, r: number) {
    const g = this.surveying(x, z, r);
    while (!g.next().done);
  }

  settled(x: number, z: number) {
    const by = ([ax, az, bx, bz]: number[]) => Math.max(ax, bx) > x - REACH && Math.min(ax, bx) < x + REACH && Math.max(az, bz) > z - REACH && Math.min(az, bz) < z + REACH;
    return !this.sites.some(by) && !(this.job && this.under.some(by));
  }
  private under: [number, number, number, number][] = [];

  *surveying(x: number, z: number, r: number): Generator<void> {
    while (this.job) { if (this.job.next().done) this.job = null; else yield; }
    if (!this.sites.length) return;
    const far = r + REACH;
    const hit = this.sites.filter(([ax, az, bx, bz]) => Math.max(ax, bx) > x - far && Math.min(ax, bx) < x + far && Math.max(az, bz) > z - far && Math.min(az, bz) < z + far);
    if (!hit.length) return;
    const taken = new Set(hit);
    this.sites = this.sites.filter((s) => !taken.has(s));
    this.job = this.measure((this.under = hit));
    while (this.job) { if (this.job.next().done) this.job = null; else yield; }
  }

  private *measure(hit: [number, number, number, number][]): Generator<void> {
    const edges = new Set<WEdge>(), nodes = new Set<WNode>();
    for (const [ax, az, bx, bz] of hit) {
      this.zone.insert(true, Math.min(ax, bx) - REACH, Math.min(az, bz) - REACH, Math.max(ax, bx) + REACH, Math.max(az, bz) + REACH);
      const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 40));
      for (let i = 0; i <= n; i++) for (const e of this.net.edgesNear(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, REACH)) { edges.add(e); nodes.add(e.a); nodes.add(e.b); }
    }
    yield* this.trace(edges, nodes);
  }

  private *trace(edges: Set<WEdge>, nodes: Set<WNode>): Generator<void> {
    const level = new Map<WNode, number>(), ground = this.ground, q0: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
    let tick = 0;
    for (const n of nodes) {
      const low = this.ground(n.x, n.z, LOWEST);
      if (!(this.ground(n.x, n.z, HIGHEST) - low > 0.5)) level.set(n, low);
      if (++tick % 16 === 0) yield;
    }
    const todo = new Set(edges), open = [...edges];
    function* settle(strict: boolean): Generator<void> {
      for (let moved = true; moved;) {
        moved = false;
        for (const e of open) {
          if (!todo.has(e)) continue;
          const from = level.has(e.a) ? e.a : level.has(e.b) ? e.b : undefined;
          if (!from) continue;
          const n = Math.max(1, Math.ceil(e.len / STEP)), p = new Float32Array(n + 1), fwd = from === e.a;
          let y = level.get(from)!, ok = true;
          for (let i = 0; i <= n; i++) {
            const k = fwd ? i : n - i, q = e.line.sample((e.len * k) / n, q0), g = ground(q.x, q.z, y);
            if (Math.abs(g - y) < JUMP) y = g; else { ok = false; if (strict) break; }
            p[k] = y;
          }
          const to = fwd ? e.b : e.a, there = level.get(to);
          if (strict && (!ok || (there !== undefined && Math.abs(there - y) > JUMP))) { yield; continue; }
          if (there === undefined) level.set(to, y);
          todo.delete(e); moved = true;
          e.deck = undefined;

          for (let i = 0; i <= n; i++) {
            const q = e.line.sample((e.len * i) / n, q0);
            if (p[i] - ground(q.x, q.z, LOWEST) > 0.5) { e.deck = p; break; }
          }
          if (!e.deck && widened(e, p, ground, LOWEST)) e.deck = p;
          yield;
        }
      }
    }
    yield* settle(true);
    yield* settle(false);
    for (const e of todo) {
      if (!e.bridge) continue;
      const n = Math.max(1, Math.ceil(e.len / STEP)), p = new Float32Array(n + 1);
      for (let i = 0; i <= n; i++) { const q = e.line.sample((e.len * i) / n, this.q); p[i] = this.ground(q.x, q.z, HIGHEST); }
      e.deck = p;
    }
    const stub = (e: WEdge) => !!e.cross || e.kind === 'link';
    const endAt = (n: WNode) => {
      const o = n.edges.find((q) => !stub(q));
      return o ? this.on(o, o.a === n ? 0 : o.len) : undefined;
    };
    for (const e of edges) {
      if (!stub(e)) continue;
      const far = (n: WNode) => {
        let prev = e;
        for (let k = 0; k < 6; k++) {
          const y = endAt(n);
          if (y !== undefined) return y;
          const o = n.edges.find((q) => q !== prev);
          if (!o) break;
          prev = o; n = o.a === n ? o.b : o.a;
        }
        return undefined;
      };
      const ya = far(e.a), yb = far(e.b);
      if (ya === undefined || yb === undefined) continue;
      const m = e.line.sample(e.len / 2, this.q), low = this.ground(m.x, m.z, LOWEST);
      if (Math.max(ya, yb) - low < 0.5 && !e.deck) continue;
      if (this.on(e, e.len / 2) > (ya + yb) / 2 - 0.6 && Math.abs(this.on(e, 0) - ya) < 0.6 && Math.abs(this.on(e, e.len) - yb) < 0.6) continue;
      e.deck = Float32Array.of(ya, yb);
    }
  }

  near(x: number, z: number) { return this.zone.cells.size > 0 && !!this.zone.at(x, z); }

  on(e: WEdge, s: number) {
    const p = e.deck;
    if (!p) { const q = e.line.sample(s, this.q); return this.ground(q.x, q.z, LOWEST); }
    const f = Math.min(Math.max(s / (e.len || 1), 0), 1) * (p.length - 1), i = Math.min(p.length - 2, Math.floor(f));
    return p[i] + (p[i + 1] - p[i]) * (f - i);
  }

  follow(e: WEdge, s: number, x: number, z: number) { return e.deck ? this.on(e, s) : this.ground(x, z, LOWEST); }
}
