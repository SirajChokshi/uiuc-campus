import { Vector3, type Quaternion } from 'three';
import { GROUP, type Physics, type RayHit } from '../../../core/physics.ts';
import { pace } from '../drive/curbs.ts';
import { clamp, mix, ramp } from '../drive/tune.ts';
import type { Spec } from '../specs.ts';

const DOWN = { x: 0, y: -1, z: 0 };
const FLOOR = GROUP.ground | GROUP.static;
const at = new Vector3(), o = { x: 0, y: 0, z: 0 };

export class Brace {
  k = 0;
  private clear = 0; private tip = 0; private stored = 0;
  private rise = [0, 0, 0, 0]; private was = [false, false, false, false];
  private lead = 0; private rear = 0; private fwd = true;
  private vel = { x: 0, z: 0 }; private p: Physics; private ends: [number, number]; private low: number; private span: number; private long: number; private hard = 0;

  constructor(p: Physics, s: Spec) {
    this.p = p;
    this.ends = [-s.l / 2 + 0.3, (s.joint ?? s.l / 2) - 0.3];
    this.span = Math.max(2, s.axles[s.axles.length - 1] - this.ends[0]);
    this.long = ramp(s.axles[0] - this.ends[0], 0.8, 2);
    this.low = Math.max(0.32, s.r * 1.05);
  }

  reset() { this.hard = this.k = this.clear = this.tip = this.stored = 0; this.was.fill(false); }

  begin(dt: number, forward: boolean, vel: { x: number; z: number }) {
    this.vel = vel; this.k = Math.max(0, this.k - dt * 2.5); this.hard = Math.max(0, this.hard - dt * 2.5); this.lead = this.rear = 0; this.fwd = forward; }

  private carries(hit: RayHit, more: number) {
    const { x, z } = this.vel, speed = Math.hypot(x, z);
    if (speed < 1 || hit.collider.handle === this.p.ground?.handle) return false;
    let gain = 0;
    for (const d of [2, 4]) {
      o.x = hit.point.x + (x / speed) * d; o.y = hit.point.y + 0.3 + d * 0.45; o.z = hit.point.z + (z / speed) * d;
      const h = this.p.raycast(o, DOWN, d * 0.45 + 0.6, FLOOR);
      if (h && h.dist > 0.001) gain = Math.max(gain, h.point.y - hit.point.y - ((-(hit.normal.x * x + hit.normal.z * z) / hit.normal.y - more) / speed) * d);
    }
    return gain > 0.35;
  }

  private meet(more: number) {
    this.k = Math.max(this.k, ramp(more, 1.5, 3.5));
    this.hard = Math.max(this.hard, ramp(more, 5, 10));
  }

  wheel(i: number, hit: RayHit | null, rise = 0) {
    if (!hit) { this.was[i] = false; return; }
    const more = rise - this.rise[i];
    if (this.was[i] && more > 1.5 && hit.normal.y > 0.93 && this.carries(hit, more)) this.meet(more);
    this.rise[i] = rise; this.was[i] = true;
    if ((i < 2) === this.fwd) this.lead += rise / 2; else this.rear += rise / 2;
  }

  private look(dt: number, pos: Vector3, q: Quaternion, vel: Vector3, n: number) {
    this.clear = this.tip = 0;
    const speed = Math.hypot(vel.x, vel.z);
    if (n < 4 || speed < 8) return;
    at.set(0, 0, this.ends[this.fwd ? 0 : 1]).applyQuaternion(q).add(pos);
    o.x = at.x + vel.x * dt * 1.5; o.y = at.y + 0.8; o.z = at.z + vel.z * dt * 1.5;
    const hit = this.p.raycast(o, DOWN, 1, FLOOR);
    if (!hit || hit.dist < 0.001 || hit.normal.y < 0.93) return;
    const high = hit.point.y - at.y, local = -(hit.normal.x * vel.x + hit.normal.z * vel.z) / hit.normal.y;
    if (high < 0.06 || local - this.lead < 1.5 || local / speed < 0.1) return;
    const rise = pace(this.p, hit, vel.x, vel.z), more = rise - this.lead;
    if (more < 1.5) return;
    const room = this.low - high, near = ramp(0.2 + 0.08 * this.long - room, 0, 0.2) * ramp(more, 1.5, 3.5);
    if (!this.carries(hit, more)) return;
    this.meet(more);
    this.clear = Math.min(14, rise * near * mix(0.85, 1.1, this.long));
    this.tip = clamp(high / this.span, 0, 0.15) * near * (this.fwd ? 1 : -1);
  }

  climb(mean: number, n: number, dt: number, pos: Vector3, q: Quaternion, vel: Vector3) {
    this.look(dt, pos, q, vel, n);
    if (n < 4) return mean + (mean > 0 ? this.stored * 0.08 * (1 - this.long) : 0);
    this.stored = Math.max(this.stored * Math.exp(-dt * 1.5), Math.max(0, mean) * this.k);
    const c = this.lead > this.rear ? mean + (this.lead - mean) * mix(0.4, 0.7, Math.max(this.hard, this.long)) * this.k : mean;
    return this.clear > 0 ? Math.max(c, this.clear) : c;
  }

  aim(normal: Vector3, fwd: Vector3) { if (this.tip) normal.addScaledVector(fwd, -this.tip).normalize(); }

  stiff(firm: number) { return mix(firm, mix(1.1, 1.5, Math.max(this.hard, this.long)), this.k); }

  soft(k: number) { return k * (1 - this.k); }
}
