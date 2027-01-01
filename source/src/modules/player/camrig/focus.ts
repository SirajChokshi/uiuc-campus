import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { FocusOptions, FocusTarget } from '../api.ts';
import { clamp, damp, Spring } from './math.ts';

const DEFAULT_SECONDS = 2.5, MAX_SECONDS = 20;
const OVERRIDE = 0.12;
const LIFT = 1.2;

export class Focus {
  readonly at: V3 = { x: 0, y: 0, z: 0 };
  weight = 0;
  distance = 0;
  private source: (() => V3) | null = null;
  private left = 0;
  private age = 0;
  private nudged = 0;
  private lift = 0;
  private measured = -1;
  private turn = new Spring();
  private tilt = new Spring();
  private ground: (x: number, y: number, z: number) => number;

  constructor(ground: (x: number, y: number, z: number) => number) { this.ground = ground; }

  get active() { return this.source !== null; }
  get fresh() { return this.active && this.age === 0; }
  get showing() { return this.weight > 0.001; }

  set(target: FocusTarget | null, opts?: FocusOptions) {
    if (!target) { this.end(); return; }
    const seconds = opts?.seconds ?? DEFAULT_SECONDS;
    if (!(seconds > 0)) { this.end(); return; }
    let source: () => V3;
    if (typeof target === 'function') source = target;
    else { const p = { x: target.x, y: target.y, z: target.z }; source = () => p; }
    this.source = source;
    this.left = Math.min(seconds, MAX_SECONDS);
    this.age = this.nudged = 0;
    this.measured = -1;
    const d = opts?.distance;
    this.distance = d !== undefined && Number.isFinite(d) && d > 0 ? clamp(d, 1.5, 40) : 0;
    this.turn.set(0); this.tilt.set(0);
    this.sample();
  }

  end() { this.source = null; }

  cut() { this.source = null; this.weight = 0; this.distance = 0; }

  private sample() {
    let p: V3 | null | undefined;
    try { p = this.source!(); } catch { p = null; }
    if (!p || !Number.isFinite(p.x + p.y + p.z)) { this.end(); return; }
    if (this.measured < 0 || this.age - this.measured > 0.5) {
      this.measured = this.age;
      const above = p.y - this.ground(p.x, p.y, p.z);
      this.lift = above > -0.5 && above < 0.4 ? LIFT - Math.max(0, above) : 0;
    }
    this.at.x = p.x; this.at.y = p.y + this.lift; this.at.z = p.z;
  }

  update(dt: number, look: number, dead: boolean) {
    const was = this.active;
    if (was) {
      this.age += dt; this.left -= dt;
      if (this.age > 0.25) this.nudged = Math.max(0, this.nudged - dt * 0.08) + look;
      if (dead || this.left <= 0 || this.nudged > OVERRIDE) this.end();
      else this.sample();
    }
    const goal = this.active ? 1 : 0;
    this.weight += (goal - this.weight) * damp(goal ? 3.5 : 2.5, dt);
    if (!goal && this.weight < 0.002) this.weight = 0;
    return was && !this.active;
  }

  bearing(from: V3) {
    const dx = this.at.x - from.x, dz = this.at.z - from.z;
    return Math.hypot(dx, dz) < 0.8 ? null : yawFromDir(dx, dz);
  }

  steer(yaw: number, goal: number, dt: number) {
    this.turn.x = yaw;
    return wrapAngle(this.turn.to(yaw + wrapAngle(goal - yaw), 0.45, dt, 3.2));
  }

  slope(from: V3, back: number) {
    return Math.atan2(from.y - this.at.y, Math.hypot(this.at.x - from.x, this.at.z - from.z) + back);
  }

  lean(pitch: number, goal: number, dt: number) {
    this.tilt.x = pitch;
    return this.tilt.to(goal, 0.5, dt, 1.2);
  }

  zoom(from: V3) {
    const d = Math.hypot(this.at.x - from.x, this.at.z - from.z);
    return -clamp((d - 12) * 0.2, 0, 10) * this.weight;
  }
}
