import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Chase, Drive } from '../camrig/chase.ts';
import { clamp, damp, ramp, Spring } from '../camrig/math.ts';

const SWING = 0.17, INTO = 0.2;
const OPEN = 4.5, CLOSER = 0.2, DROP = 0.03;
const EASE = 0.45, MOST = 1.45;

export class DriftView {
  depth = 0;
  swing = 0;
  into = 0;
  private deep = new Spring();
  private side = new Spring();
  private last = 0;
  private rate = 0;

  reset() { this.depth = this.swing = this.into = this.rate = 0; this.deep.set(0); this.side.set(0); }

  update(dt: number, d: Drive, c: Chase, aside: number, snap: boolean) {
    if (snap) { this.reset(); this.last = c.heading; }
    if (!d.drift && !this.depth && !this.side.x) { this.last = c.heading; this.rate = 0; return; }
    if (dt > 0) this.rate += (clamp(wrapAngle(c.heading - this.last) / dt, -3, 3) - this.rate) * damp(12, dt);
    this.last = c.heading;
    const ground = Math.hypot(d.vx, d.vz), slip = d.speed > 2 && ground > 4 ? wrapAngle(d.yaw - yawFromDir(d.vx, d.vz)) : 0;
    const free = c.calmView && !c.reversing ? 1 - ramp(0.15, 0.6, Math.abs(aside)) : 0;
    const want = clamp(d.drift ?? 0, 0, 1) * ramp(0.06, 0.24, Math.abs(slip)) * (1 - ramp(1.1, 1.6, Math.abs(slip))) * ramp(5, 11, ground) * free * (1 - c.air) * c.frame.drift;
    this.depth = this.deep.to(want, want > this.depth ? 0.45 : 0.7, dt);
    const lean = Math.sign(slip) * want * (0.75 + 0.25 * ramp(0.2, 0.45, Math.abs(slip)));
    const was = this.side.x;
    let side = this.side.to(lean, Math.abs(lean) > Math.abs(was) ? 0.45 : 0.7, dt, EASE / INTO);
    const gain = (INTO - SWING) * (side - was), room = Math.max(0.05, MOST - Math.abs(this.rate)) * dt;
    if (gain * this.rate > 0 && Math.abs(gain) > room) { side = this.side.x = was + (Math.sign(gain) * room) / (INTO - SWING); this.side.v = (side - was) / dt; }
    if (!want && this.depth < 0.002 && Math.abs(side) < 0.002) { this.reset(); return; }
    this.swing = -SWING * side; this.into = INTO * side;
    c.heading = wrapAngle(c.heading + this.swing);
    c.fov += OPEN * this.depth;
    c.dist -= CLOSER * this.depth;
    c.pitch -= DROP * this.depth;
  }

  aim(look: V3, eye: V3, room: number) {
    if (!this.into) return;
    const a = this.into * room, s = Math.sin(a), k = Math.cos(a), x = look.x - eye.x, z = look.z - eye.z;
    look.x = eye.x + x * k + z * s; look.z = eye.z + z * k - x * s;
  }
}
