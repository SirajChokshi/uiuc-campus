import { Vector3 } from 'three';
import { GROUP, type Physics } from '../../../core/physics.ts';
import { approach, clamp, mix, ramp } from '../drive/tune.ts';

const DOWN = { x: 0, y: -1, z: 0 };
const o = { x: 0, y: 0, z: 0 };

export const timeDown = (h: number, vy: number, g: number) => (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, h)))) / g;

export function blow(vel: Vector3, n: Vector3) {
  const fall = Math.max(0, -vel.y);
  if (n.y < 0.8 || n.y > 0.9995) return fall;
  return clamp(-vel.dot(n), fall * 0.5, fall * 1.15);
}

export class Arc {
  left = 0;
  private from = 0; private readonly goal = new Vector3(0, 1, 0);
  private t = 0; private span = 1; private carry = 0;
  private p: Physics;
  constructor(p: Physics) { this.p = p; }

  launch(up: Vector3, fwd: Vector3) {
    this.t = 0; this.span = 0;
    this.carry = ramp(up.y, 0.9, 0.95);
    this.from = clamp(fwd.y, 0, 0.3);
  }

  look(pos: Vector3, vel: Vector3, height: number, g: number, floor: Vector3) {
    let t = timeDown(height, vel.y, g), found = height < 40;
    for (let i = 0; i < 2; i++) {
      const a = clamp(t, 0.2, 1.5);
      o.x = pos.x + vel.x * a; o.z = pos.z + vel.z * a; o.y = pos.y + Math.max(1, vel.y * a - 0.5 * g * a * a + 1);
      const hit = this.p.raycast(o, DOWN, 60, GROUP.ground | GROUP.static);
      if (!hit || hit.dist < 0.001) break;
      t = timeDown(pos.y - hit.point.y, vel.y, g); found = true;
      if (hit.normal.y > 0.8) this.goal.set(hit.normal.x, hit.normal.y, hit.normal.z); else this.goal.set(0, 1, 0);
      if (i === 1) floor.copy(this.goal);
    }
    this.left = found ? t : 0;
    if (!this.span && found) this.span = Math.max(0.3, this.t + t);
  }

  aim(dt: number, floor: Vector3, fwd: Vector3, out: Vector3, trim: number) {
    this.t += dt; this.left = Math.max(0, this.left - dt);
    const held = !this.span ? 0 : this.carry * (1 - ramp(this.t / this.span, 0, 0.55)) * ramp(this.left, 0.45, 0.8) * (1 - ramp(Math.abs(trim), 0, 0.12));
    const l = Math.hypot(fwd.x, fwd.z) || 1, dx = fwd.x / l, dz = fwd.z / l;
    const more = Math.max(0, this.from + (floor.x * dx + floor.z * dz)) * 0.7 * held;
    out.set(floor.x - dx * more, floor.y, floor.z - dz * more);
    return out.normalize();
  }

  static trim(now: number, to: number, rate: number, dt: number) {
    const back = Math.abs(to) < Math.abs(now) || to * now < 0;
    return approach(now, to, dt * rate * (back ? 1.8 : 1));
  }
}

const load = { rate: 1, room: 1 };
export function laden(since: number, fall: number, rising: boolean) {
  const w = since < 0.8 ? (1 - ramp(since, 0.25, 0.8)) * ramp(fall, 3, 10) : 0;
  load.rate = mix(1, rising ? 0.6 : 1.1, w); load.room = 1 + 0.2 * w;
  return load;
}
