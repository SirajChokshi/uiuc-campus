import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, Path } from '../../graph.ts';
import { at, local } from '../../packs/jobs/roads.ts';
import { clamp } from '../../packs/jobs/rules.ts';
import { giveWay, looseOf, type Loose } from '../../play-real/traffic/loose.ts';
import { kit } from '../../plan.ts';
import type { Rail } from './api.ts';

export interface Ground { y(p: XZ): number; player(): Vehicle }

export function clearance(v: Vehicle, p: XZ, yaw: number, o: Vehicle) {
  const dx = o.position.x - p[0], dz = o.position.z - p[1];
  const f = -dx * Math.sin(yaw) - dz * Math.cos(yaw), r = dx * Math.cos(yaw) - dz * Math.sin(yaw);
  if (f < 0 || Math.abs(r) > (v.size.x + o.size.x) / 2 + 0.9) return Infinity;
  return f - (v.size.z + o.size.z) / 2;
}

export class Body {
  v: Vehicle; at: XZ; yaw: number; y: number; side = 0;
  private g: Ground; private loose: Loose | null; private off: XZ = [0, 0]; private twist = 0; private fresh = false;
  onBack?: () => void;
  constructor(v: Vehicle, g: Ground) {
    this.v = v; this.g = g; this.at = at(v.position); this.yaw = v.yaw; this.y = v.position.y;
    this.loose = looseOf(v) ?? giveWay(v, { from: 5 }, () => { this.onBack?.(); this.blend(); });
  }
  get reeling() { return !!this.loose?.reeling(); }
    get turning() { return Math.abs(this.twist); }
  blend() { this.fresh = true; }
  pose(path: Path, s: number, speed: number, dt: number, side = 0) {
    const a = path.sample(s - 2.5).at, b = path.sample(s + 2.5).at, c = path.sample(s).at;
    const yaw = dist(a, b) > 0.5 ? yawFromDir(b[0] - a[0], b[1] - a[1]) : this.yaw;
    this.side = dt ? this.side + clamp(side - this.side, -1.5 * dt, 1.5 * dt) : side;
    const p = this.side ? local(c, yaw, 0, this.side) : c;
    if (this.reeling) { this.at = at(this.v.position); this.yaw = this.v.yaw; return; }
    if (this.fresh) { this.fresh = false; this.off = [this.v.position.x - p[0], this.v.position.z - p[1]]; this.twist = wrapAngle(this.v.yaw - yaw); }
    const d = Math.hypot(this.off[0], this.off[1]);
    if (d > 0 || this.twist) {
      const step = (Math.abs(speed) * 0.5 + 0.6) * dt, k = d > step ? 1 - step / d : 0;
      this.off = [this.off[0] * k, this.off[1] * k];
      this.twist -= clamp(this.twist, -1.8 * dt, 1.8 * dt);
    }
    this.at = [p[0] + this.off[0], p[1] + this.off[1]]; this.yaw = yaw + this.twist;
    const gy = this.g.y(this.at);
    this.y = dt && Math.abs(gy - this.y) < 1 ? this.y + (gy - this.y) * (1 - Math.exp(-dt * 8)) : gy;
    if (this.loose) { this.loose.clear(); this.loose.place(this.at[0], this.y, this.at[1], this.yaw, speed); }
    else this.v.place(this.at[0], this.y, this.at[1], this.yaw, speed);
  }
}

export class Driver implements Rail {
  v: Vehicle; path: Path; s = 0; speed = 0; cruise: number; side = 0; yields = true;
  body: Body; private g: Ground;
    limit = Infinity;
    gap = 3;
  after?: () => void;
  constructor(body: Body, g: Ground, path: Path, cruise: number) {
    this.body = body; this.v = body.v; this.g = g; this.path = path; this.cruise = cruise; this.side = body.side;
    this.s = path.project(body.at).s;
    body.blend();
    body.onBack = () => { this.s = this.path.project(at(this.v.position), Math.max(0, this.s - 20), this.s + 30).s; };
  }
  get at() { return this.body.at; }
  get done() { return this.s >= this.path.length - 1; }
  park(side: number) { this.side = side; this.body.pose(this.path, this.s, 0, 0, side); }
  follow(path: Path) {
    const lead = dist(this.body.at, path.points[0].at) > 3 ? new Path([{ at: this.body.at, width: path.points[0].width }, ...path.points]) : path;
    this.path = lead; this.s = 0; this.body.side = this.side = 0; this.body.blend();
  }
  tick(dt: number) {
    if (this.body.reeling) { this.speed = 0; this.body.pose(this.path, this.s, 0, dt); this.after?.(); return; }
    const end = Math.min(this.path.length, this.limit) - this.s;
    let want = this.cruise * (1 - 0.5 * clamp(kit.bendAt(this.path, this.s + 6, 10)));
    want = Math.min(want, Math.sqrt(Math.max(0, 2 * 3 * (end - 0.5))));
    if (this.body.turning > 0.8) want = Math.min(want, 3);
    if (this.yields) want = Math.min(want, Math.sqrt(Math.max(0, 2 * 4 * (clearance(this.v, this.body.at, this.body.yaw, this.g.player()) - this.gap))));
    this.speed = Math.max(0, clamp(want, this.speed - 6 * dt, this.speed + 3 * dt));
    this.s = Math.min(this.path.length, this.s + this.speed * dt);
    this.body.pose(this.path, this.s, this.speed, dt, this.side);
    this.after?.();
  }
}
