import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import { RANGE } from '../api.ts';

export const GRACE = 12;
export const MOST = 35;
const STALL = 10;
const DETOUR = 15, PACE = 3;

export class Approach {
  private best = Infinity;
  private gained = 0;
  private next = 0;
  private until = GRACE;

  due(t: number, me: XZ, stop: XZ, near: number, route?: (a: XZ, b: XZ) => number): boolean {
    if (t >= MOST) return true;
    const straight = dist(me, stop);
    if (t > GRACE && (near <= RANGE || straight < 20)) return true;
    if (t >= this.next) {
      this.next = t + 1;
      let way = straight;
      if (route) try { const r = route(me, stop); if (Number.isFinite(r)) way = Math.max(straight, r); } catch {   }
      if (way - straight > DETOUR) this.until = Math.max(this.until, Math.min(MOST, way / PACE));
      if (way < this.best - 3) { this.best = way; this.gained = t; }
    }
    return t > this.until && t - this.gained > STALL;
  }
}
