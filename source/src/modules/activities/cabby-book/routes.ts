import type { XZ } from '../../../core/data.ts';
import { dist, Path, type RoadGraph } from '../graph.ts';
import type { Sites } from '../sites.ts';

const FARTHEST = 12000;
const DROP = 300;
const ASTRAY = 25;
const guess = (a: XZ, b: XZ) => dist(a, b) * 1.3;
const known = (r: number) => Number.isFinite(r) && r > 0;

export class Routes {
  private sites: Sites;
  private goals = new Map<string, XZ | null>();
  private tree?: { at: XZ; reach: (b: XZ) => number };

  private route?: (a: XZ, b: XZ) => XZ[];

  constructor(sites: Sites, route?: (a: XZ, b: XZ) => XZ[]) { this.sites = sites; this.route = route; }
  get g(): RoadGraph { return this.sites.graph('legal'); }

  inside(at: XZ): XZ {
    const b = this.sites.data?.manifest?.bounds;
    return b ? [Math.min(b.maxX - 20, Math.max(b.minX + 20, at[0])), Math.min(b.maxZ - 20, Math.max(b.minZ + 20, at[1]))] : at;
  }

  goal(at: XZ): XZ | null {
    const k = `${Math.round(at[0])},${Math.round(at[1])}`;
    let g = this.goals.get(k);
    if (g === undefined) {
      if (this.goals.size > 500) this.goals.clear();
      const p = this.inside(at);
      this.goals.set(k, (g = (this.sites.curb(p, DROP) ?? this.sites.curb(p, DROP * 3))?.lane ?? null));
    }
    return g;
  }

  length(from: XZ, goal: XZ, slack = 15) {
    if (!this.tree || dist(this.tree.at, from) > slack) this.tree = { at: from, reach: this.g.reachFrom(from, FARTHEST) };
    const r = this.tree.reach(goal);
    return known(r) ? Math.max(r, dist(from, goal)) : guess(from, goal);
  }

  toward(from: XZ, goal: XZ): (at: XZ) => number {
    let way: Path | null = null, along = 0, sought: XZ | null = null, seen: XZ | null = null, left = 0;
    const seek = (at: XZ) => {
      sought = [at[0], at[1]]; along = 0;
      const pts = this.g.route(at, goal)?.points ?? (this.g.empty ? [] : (this.route?.(at, goal) ?? []).map((q) => ({ at: q, width: 8 })));
      way = pts.length > 1 ? new Path([{ at: sought, width: 8 }, ...pts, { at: goal, width: 8 }]) : null;
    };
    seek(from);
    return (at) => {
      if (seen && dist(seen, at) < 6) return left;
      const crow = dist(at, goal);
      seen = [at[0], at[1]];
      if (crow < 30) return (left = crow);
      let on = way?.project(at, along - 40, along + 250);
      if (way && on!.d > ASTRAY) on = way.project(at);
      if ((!on || on.d > ASTRAY) && dist(sought!, at) > 60) { seek(at); on = way ? { s: 0, d: 0 } : undefined; }
      if (!way || !on) return (left = guess(at, goal));
      along = on.s;
      return (left = Math.max(crow, way.length - on.s + on.d));
    };
  }
}
