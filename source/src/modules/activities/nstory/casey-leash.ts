import type { XZ } from '../../../core/data.ts';
import { dist, type Path } from '../graph.ts';
import { walks } from './casey-pace.ts';

export const HEAR = 16;
const ASTRAY = 45, LAG = 12, LAG_ON_WAY = 30, JUMP = 15, ON_WAY = 20;

export type Gone = 'drove' | 'wandered' | 'lagged' | 'jumped';

export class Leash {
  private way: Path | null = null;
  private lag = 0;
  private astray = 0;
  private rode = 0;
  private closest = Infinity;
  private nearest = Infinity;
  private stalled = 0;

  along(way: Path | null) { this.way = way; this.lag = this.astray = this.rode = 0; this.closest = this.nearest = Infinity; this.stalled = 0; }

  onWay(me: XZ, goal: XZ) { return dist(me, goal) < ON_WAY || (!!this.way && this.way.project(me).d < ON_WAY); }

  check(dt: number, me: XZ, her: XZ, goal: XZ, riding: boolean, pace: number, jumped: number): Gone | null {
    const gap = dist(me, her);
    if (jumped > JUMP && gap > LAG) return 'jumped';
    if (riding) {
      this.rode += dt;
      if (pace > 1.5 || gap > 6 || this.rode > 1.5) return 'drove';
      return null;
    }
    this.rode = 0;
    const on = this.onWay(me, goal);
    const far = gap > (on ? LAG_ON_WAY : LAG);
    if (!far) { this.nearest = Infinity; this.stalled = 0; }
    else if (gap < this.nearest - 0.3) { this.nearest = gap; this.stalled = 0; } else this.stalled += dt;
    const closing = far && walks(pace) && this.stalled < 1.5;
    if (closing) this.lag = 0;
    else this.lag = far ? this.lag + dt : 0;
    if (!closing && (this.lag > (on ? 4 : 1) || gap > (on ? LAG_ON_WAY + 15 : HEAR - 1))) return 'lagged';
    if (closing && gap > (on ? LAG_ON_WAY + 15 : HEAR + 4)) return 'lagged';
    const off = this.way ? this.way.project(me).d : 0, left = dist(me, goal);
    this.closest = Math.min(this.closest, left);
    this.astray = off > ASTRAY && left > this.closest + 10 ? this.astray + dt : 0;
    return this.astray > 0.5 ? 'wandered' : null;
  }
}
