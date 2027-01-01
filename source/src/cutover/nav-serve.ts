import type { Road, XZ } from '../core/data.ts';
import type { Edge, GNode, Graph } from '../modules/world/graph.ts';
import { shareDriveNet } from '../modules/world/move-guide/drivenet.ts';
import { scrambleIn } from '../modules/world/ngarage/scramble.ts';
import { Router } from '../modules/world/route.ts';
import { Signals } from '../modules/world/signals.ts';

export type Control = 'none' | 'stop' | 'signal';

export interface NavData {
  g: Graph;
  sig: Signals;
  cuts: Map<Edge, [number, number]>;
  end(e: number, k: number): { kind: Control; stopDistance: number };
  walk(hw: number, e: number, k: number): number;
  walker(): Router;
}

export function serveNav(ctx: { time: number }, D: NavData) {
  const { g, sig } = D;
  const penalty = (n: GNode) => (sig.byNode.has(g.nodes[n.i]) ? 6 : n.edges.length > 2 ? 1.5 : 0);
  const drive = new Router(g.without(D.cuts), 'drive', penalty);
  shareDriveNet(ctx, () => drive, penalty);
  let walk: Router | null = null;
  const walker = () => {
    if (walk) return walk;
    walk = D.walker();
    walk.walkOff = (e, side) => {
      const src = g.byRoad.get(e.road.id)?.[0], w = src ? D.walk(e.hw, src.i, side > 0 ? 1 : 0) : NaN;
      return Number.isNaN(w) ? Math.max(0, e.hw - 0.8) : w;
    };
    return walk;
  };
  walker();
  const cache = new Map<string, XZ[]>();
  return {
    route(a: XZ, b: XZ, mode: 'drive' | 'walk'): XZ[] {
      const k = `${mode}${a[0].toFixed(0)},${a[1].toFixed(0)},${b[0].toFixed(0)},${b[1].toFixed(0)}`;
      let r = cache.get(k);
      if (!r) {
        r = (mode === 'walk' ? walker() : drive).route(a, b);
        if (cache.size > 200) cache.clear();
        cache.set(k, r);
      }
      return r.map((p): XZ => [p[0], p[1]]);
    },
    streetName(x: number, z: number) {
      const hs = g.near(x, z, 60, (e) => !!e.road.name && e.cls === 'drive');
      hs.sort((p, q) => p.d - p.e.hw - (q.d - q.e.hw));
      return hs[0]?.e.road.name ?? g.near(x, z, 15, (e) => !!e.road.name && e.cls === 'walk')[0]?.e.road.name;
    },
    signal: (n: string, r: Road) => sig.light(n, r, ctx.time),
    scramble(n: string, r: Road) { const f = sig.find(n, r); return !f || f[1] < 0 ? null : scrambleIn(f[0], ctx.time); },
    walkSignal(n: string, r: Road) { const f = sig.find(n, r); return !f || f[1] < 0 ? 'none' : Signals.walk(f[0], f[1], ctx.time); },
    control(n: string, r: Road) {
      const node = g.byId.get(n);
      for (const e of g.byRoad.get(r.id) ?? []) {
        const k = e.b === node ? 1 : e.a === node ? 0 : -1;
        if (k !== -1) return D.end(e.i, k);
      }
      return { kind: 'none' as Control, stopDistance: 0 };
    },
  };
}
