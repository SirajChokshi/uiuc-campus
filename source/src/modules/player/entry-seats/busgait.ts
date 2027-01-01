import type { Object3D } from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, ramp } from '../camrig/math.ts';
import type { P2 } from '../ncam/busway.ts';
import { climb, climbed, climbTo, carried, footholds, onSteps, type Footholds } from './busclimb.ts';
import { doorsOpen, hurryDoors } from './bussteps.ts';
import type { AnySide } from './driverwalk.ts';

const CLIMB = 2.1;
const AJAR = 0.8;
const STAND = 0.4, WAIT = 1;

export interface Going { v: Vehicle; path: P2[]; marks: number[]; foot: number; total: number; entering: boolean; low: number; t: number; hurried: boolean; d: number }

export class BusGait {
  readonly f: Footholds;
  readonly tail: boolean;
  private side: AnySide;
  private driver: boolean;
  private waited = 0;
  private limit = Infinity;
  private laid: P2[] | null = null;
  private gate = Infinity;
  private ctx: Ctx;

  constructor(side: AnySide, w: Going, driver: boolean, ctx: Ctx) {
    this.ctx = ctx;
    this.side = side; this.driver = driver;
    this.f = footholds(side.doorway, w.low - side.y);
    this.tail = w.path.some((q) => q.z > side.hl && Math.abs(q.x) < side.hw + 1.5);
  }

  begin(w: Going, body: Object3D) {
    this.waited = 0; this.limit = Infinity; this.laid = null;
    climb(w.v, body, this.f, w.entering, this.driver, this.driver && !w.entering && !w.d, () => this.ctx.time ?? 0);
    if (!w.entering && w.d > 0 && w.d < w.foot) climbTo(this.side.local(body.position).x, 0);
  }

  private gateOf(w: Going) {
    const edge = this.f.w.treads[0].x, s = w.entering ? 1 : -1, stop = edge + s * STAND, { path, marks } = w;
    for (let i = 1; i < path.length; i++) {
      if (w.entering ? marks[i] <= w.foot + 1e-6 : marks[i - 1] >= w.foot - 1e-6) continue;
      const a = (path[i - 1].x - stop) * s, b = (path[i].x - stop) * s;
      if (a >= 0 && b < 0) return marks[i - 1] + ((marks[i] - marks[i - 1]) * a) / (a - b);
      if (a < 0) {
        const first = w.entering ? marks[i - 1] <= w.foot + 1e-6 : i === 1;
        return first && (path[i - 1].x - edge) * s > 0.15 ? marks[i - 1] : Infinity;
      }
    }
    return Infinity;
  }

  private hold(w: Going, want: number, dt: number) {
    this.limit = Infinity;
    if (this.laid !== w.path) { this.laid = w.path; this.gate = this.gateOf(w); }
    const left = this.gate - w.d;
    if (left > 6 || left < -0.05 || this.waited >= WAIT) return want;
    if (!this.driver) hurryDoors(w.v, dt);
    if (doorsOpen(w.v) >= AJAR || left > 2.5) return want;
    this.waited += dt;
    this.limit = Math.max(w.d, this.gate);
    return Math.min(want, Math.sqrt(2 * 12 * Math.max(0, left)));
  }

  reach(w: Going & { pace: number }, by: number) {
    if (w.d + by <= this.limit) return by;
    const most = Math.max(0, this.limit - w.d);
    if (most <= 1e-4) w.pace = 0;
    return most;
  }

  private within(q: P2, out: number) { return out <= 0.01 && q.x < this.side.hw + 1.2; }

  height(q: P2, out: number, g: number) {
    if (!this.within(q, out)) return g;
    const a = this.f.at;
    return q.x >= a[0].x ? g : this.side.y + carried(this.f, q.x);
  }

  pace(w: Going, q: P2, out: number, want: number, dt: number) {
    const t = this.f.w.treads, edge = t[0].x;
    want = this.hold(w, want, dt);
    if (!this.within(q, out)) return want;
    const rise = this.f.w.floor - this.f.at[0].y, n = t.length;
    const climbPace = n > 1 ? CLIMB : rise > 0.2 ? 2.6 : want;
    const last = t[n - 1].x, k = ramp(edge + 0.9, edge + 0.35, q.x) * ramp(last - 0.7, last - 0.25, q.x);
    const most = w.hurried ? climbPace * 1.5 : climbPace;
    return want + (Math.min(want, most) - want) * k;
  }

  swingAt(foot: P2) { return Math.max(0.7, foot.x - this.f.w.treads[this.f.w.treads.length - 1].x + 0.1); }

  pose(q: P2, out: number, dt: number) { climbTo(this.within(q, out) ? q.x : 9, dt); }
  stepping(q: P2, out: number) { return this.within(q, out) && onSteps(this.f, q.x) > 0.3; }
  end(seated: boolean) { climbed(seated && this.driver); }
}

export function glide(v: Vehicle, least: number) { return Math.max(least, clamp(0.7 + v.size.z * 0.09, 1.1, 2.1)); }

export function glideOut(cam: object, v: Vehicle) {
  const c = cam as { blend?: number; blendTime?: number };
  if (c.blend === 0 && c.blendTime !== undefined) c.blendTime = glide(v, c.blendTime);
}

let gliding: { v: Vehicle; until: number; ctx: Ctx } | null = null;
export function swingIn(ctx: Ctx, v: Vehicle) { gliding = { v, ctx, until: (ctx.time ?? 0) + 0.5 }; }
export function swingsRound(v: Vehicle) {
  const g = gliding;
  if (!g || g.v !== v) return false;
  gliding = null;
  return (g.ctx.time ?? 0) <= g.until;
}
