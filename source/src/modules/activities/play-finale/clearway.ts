import type { XZ } from '../../../core/data.ts';
import type { Path } from '../graph.ts';
import { pos, type Driver } from '../packs/story/driver.ts';
import { attempt } from '../packs/story/hooks.ts';
import { smooth } from '../packs/story/rules.ts';
import { isCarRoad } from '../sites.ts';
import type { Stage } from '../packs/story/stage.ts';

export function sweepCourse(st: Stage, route: Path, from: number, to: number, hidden: boolean) {
  const S = st.ctx.services, end = Math.min(route.length, to);
  for (let s = Math.max(0, from); s <= end; s += 30) {
    const at = route.sample(s).at;
    if (!hidden || !st.sees(at, 260)) S.traffic?.clear?.(at[0], at[1], 28);
  }
  for (const b of S.transit?.buses ?? []) {
    const v = b.vehicle;
    if (!v || v === st.P.vehicle || !S.vehicles.all.includes(v)) continue;
    const at = pos(v), q = route.project(at);
    if (q.d < 15 && q.s >= from - 10 && q.s <= end && (!hidden || !st.sees(at, 260))) attempt(() => S.vehicles.remove(v));
  }
}

function laned(st: Stage, p: Path) {
  return smooth(p, (at, dx, dz) => { const h = st.ctx.geo.nearestRoad(at[0], at[1], 8, isCarRoad); return h ? (h.x - at[0]) * -dz + (h.z - at[1]) * dx + (h.road.oneway ? 0 : 1.8) : 0; });
}

export class Clearway {
  private held = 0;
  private sweep = 0;
  private st: Stage;
  private route: Path;
  constructor(st: Stage, route: Path) { this.st = st; this.route = route; }

  tick(dt: number, d: Driver, him: number, firm: boolean, short = 0): boolean {
    const st = this.st, slow = d.want > 10 && d.v < d.want * 0.45;
    this.held = slow ? this.held + dt : Math.max(0, this.held - dt * 2);
    if ((this.sweep -= dt) <= 0) {
      this.sweep = 0.5;
      if (firm && short > 25 && !st.sees(d.at, 220)) return true;
      sweepCourse(st, this.route, him + 20, him + 220, true);
      if (this.held > 1) sweepCourse(st, this.route, him - 10, him + 60, true);
    }
    if (!firm || this.held < 2) return false;
    const at: XZ = d.at;
    if (!st.sees(at, 220)) { this.held = 0; return true; }
    if (this.held > 3 && d.live) { this.held = 0; d.glide(laned(st, d.path)); }
    return false;
  }
}
