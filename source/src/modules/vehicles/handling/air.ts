import { Vector3 } from 'three';
import { GROUP, type Physics, type RAPIER } from '../../../core/physics.ts';
import type { Controls } from '../chassis.ts';
import { approach, clamp } from './drift.ts';
import type { Tune } from './profiles.ts';

const DOWN = { x: 0, y: -1, z: 0 };
const want = new Vector3(), err = new Vector3(), o = new Vector3(), spin = new Vector3();

export class Flight {
  down = 9;
  height = 0;
  private p: Physics;
  private floor = new Vector3(0, 1, 0);
  private look = 0;
  private pitch = 0; private bank = 0;
  private armed = false;
  private before = new Vector3();

  constructor(p: Physics) { this.p = p; }
  reset() { this.down = 9; this.height = 0; this.pitch = this.bank = 0; this.look = 0; this.floor.set(0, 1, 0); }
  land(time: number) { if (time > 0.2) this.down = 0; }

  mark(w: Vector3) { this.before.copy(w); }

  climb = 0;
  private nrm = { x: 0, y: 1, z: 0 };

  survey(c: RAPIER.DynamicRayCastVehicleController, vel: Vector3) {
    let top = 0;
    for (let i = 0; i < 4; i++) {
      if (!c.wheelIsInContact(i)) continue;
      const n = c.wheelContactNormal(i, this.nrm);
      if (n && n.y > 0.9) top = Math.max(top, -(n.x * vel.x + n.z * vel.z) / n.y);
    }
    this.climb = Math.min(12, top);
  }

  absorb(vel: Vector3, w: Vector3, up: Vector3, preY: number) {
    const room = Math.max(0.45, this.climb - preY), gain = vel.y - preY;
    if (gain > room) vel.y = preY + room + (gain - room) * 0.3;
    err.subVectors(w, this.before);
    const y = err.dot(up);
    err.addScaledVector(up, -y);
    const l = err.length();
    if (l > 0.35) w.addScaledVector(err, -(1 - (0.35 + (l - 0.35) * 0.3) / l));
  }

  fly(dt: number, begun: boolean, pos: { x: number; y: number; z: number }, vel: Vector3, w: Vector3, up: Vector3, fwd: Vector3, right: Vector3, k: Controls, u: Tune, driver: boolean, fresh: boolean) {
    if (begun) { this.armed = k.throttle <= 0.1; this.pitch = this.bank = 0; this.look = 0; }
    if ((this.look -= dt) <= 0) {
      this.look = 0.1;
      const ahead = 0.35;
      o.set(pos.x + vel.x * ahead, pos.y + 1, pos.z + vel.z * ahead);
      const hit = this.p.raycast(o, DOWN, 40, GROUP.ground | GROUP.static);
      this.height = hit ? hit.dist - 1 : 40;
      if (hit && hit.normal.y > 0.8) this.floor.set(hit.normal.x, hit.normal.y, hit.normal.z); else this.floor.set(0, 1, 0);
    }
    if (this.height > 0.5 || vel.y > 1.5) vel.y -= 3 * dt;
    if (up.y < -0.2 && (this.height < 4 || !driver)) return;
    if (k.throttle <= 0.1) this.armed = true;
    const trimP = !driver ? 0 : this.armed || k.throttle < 0 ? -clamp(k.throttle, -1, 1) * 0.3 : 0;
    const trimR = driver ? clamp(k.steer, -1, 1) * 0.22 : 0;
    this.pitch = approach(this.pitch, trimP, dt * 1.2);
    this.bank = approach(this.bank, trimR, dt * 1.5);
    want.copy(this.floor).addScaledVector(fwd, -this.pitch).addScaledVector(right, -this.bank).normalize();
    err.crossVectors(up, want);
    if (up.y < 0) err.copy(fwd).multiplyScalar(1 - up.y);
    const yr = w.y;
    spin.set(w.x, 0, w.z);
    const strength = (fresh ? 5 : 2.5) * (this.height < 2 ? 1.4 : 1);
    err.multiplyScalar(strength);
    if (err.length() > 3) err.setLength(3);
    spin.lerp(err, Math.min(1, dt * (fresh ? 6 : 2.5)));
    w.x = spin.x; w.z = spin.z;
    const goal = driver ? clamp(k.steer, -1, 1) * 1.5 * u.air : 0;
    w.y = !fresh ? yr : approach(yr, goal, dt * (goal ? 4 : 2.5) * u.air);
  }

  straighten(dt: number, w: Vector3, up: Vector3, hard: number) {
    err.set(-up.z, 0, up.x);
    if (err.length() < 0.2 || up.y < -0.3) return;
    const yr = w.y;
    w.x += (err.x * 6 - w.x) * Math.min(1, dt * 5 * hard);
    w.z += (err.z * 6 - w.z) * Math.min(1, dt * 5 * hard);
    w.y = yr;
  }

  settle(dt: number, vel: Vector3, w: Vector3, up: Vector3, grade: number) {
    this.down += dt;
    if (this.down > 0.6) return;
    const k = 1 - this.down / 0.6;
    if (vel.y > grade + 0.3) vel.y = grade + 0.3;
    const yr = w.dot(up);
    w.addScaledVector(up, -yr).multiplyScalar(1 - Math.min(1, dt * 10 * k)).addScaledVector(up, yr);
  }
}
