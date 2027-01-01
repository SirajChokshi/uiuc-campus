import type { XZ } from '../../../../../core/data.ts';
import { wrapAngle } from '../../../../../core/geo.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import { clamp, toward } from '../../../packs/jobs/rules.ts';

export interface Room { space(dir: number): number;   heading(): number }

export class Breakout {
  on = false;
  private t = 0; private phase: 'back' | 'swing' = 'back'; private dir = 1; private rest = 0; private still = 0; private tries = 0; private tight = 0; private x = 0; private z = 0;

  stop() { this.on = false; this.still = 0; }

  wants(v: Vehicle, foe: XZ, room: Room, dt: number, blocked: boolean) {
    this.rest -= dt;
    if (this.on || this.rest > 0 || v.kinematic || v.speed > 3.5) { this.still = 0; return false; }
    const rx = foe[0] - v.position.x, rz = foe[1] - v.position.z, s = Math.sin(v.yaw), c = Math.cos(v.yaw);
    const fore = -rx * s - rz * c, lat = rx * c - rz * s;
    const facing = fore > 1.5 && fore < 10 && Math.abs(lat) < 3;
    const err = Math.abs(wrapAngle(room.heading() - v.yaw));
    this.still = (facing && (blocked || err > 1.2)) || (err > 1.9 && fore > 0 && Math.hypot(rx, rz) < 12) ? this.still + dt : Math.max(0, this.still - dt);
    if (this.still < 0.25) return false;
    this.still = 0;
    if (Math.hypot(v.position.x - this.x, v.position.z - this.z) > 15) this.tries = 0;
    if (this.tries >= 3) { this.rest = 4; this.tries = 0; return false; }
    if (room.space(-1) < 2.5 && room.space(1) < 2 && (this.tight += 0.25) < 1.5) return false;
    this.tight = 0;
    this.tries++; this.x = v.position.x; this.z = v.position.z;
    return true;
  }

  begin(v: Vehicle, foe: XZ, room: Room) {
    const err = wrapAngle(room.heading() - v.yaw), lat = (foe[0] - v.position.x) * Math.cos(v.yaw) - (foe[1] - v.position.z) * Math.sin(v.yaw);
    this.dir = Math.abs(err) < 2.2 ? Math.sign(err) || 1 : lat > 0 ? 1 : -1;
    this.on = true; this.t = 0;
    this.phase = room.space(-1) > 2.5 && (room.space(1) < 5 || Math.abs(err) > 1.6) ? 'back' : 'swing';
  }

  tick(v: Vehicle, room: Room, dt: number) {
    if (!this.on) return false;
    const b = v.body?.isValid() && v.body.isDynamic() ? v.body : null;
    this.t += dt;
    const err = wrapAngle(room.heading() - v.yaw), sp = v.speed;
    if (!b || v.kinematic || this.t > 3.2 || (this.phase === 'swing' && Math.abs(err) < 0.45) || (this.phase === 'back' && this.t > 0.3 && Math.abs(err) < 0.6)) return this.end();
    const dir = Math.abs(err) < 2.4 ? Math.sign(err) || this.dir : this.dir;
    this.dir = dir;
    const w = b.angvel(), u = b.linvel(), fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
    const spin = (rate: number) => { if (w.y * dir < rate) b.setAngvel({ x: w.x, y: toward(w.y, dir * rate, 12 * dt), z: w.z }, true); };
    const shove = (k: number) => b.setLinvel({ x: u.x + fx * k * dt, y: u.y, z: u.z + fz * k * dt }, true);
    if (this.phase === 'back') {
      if (this.t > 1.5 || room.space(-1) < 1.2 || (Math.abs(err) < 1.3 && room.space(1) > 3) || (Math.abs(err) < 0.9 && this.t > 0.5)) { this.phase = 'swing'; return true; }
      v.control(-1, -dir, 0);
      if (sp > -7) shove(-7);
      if (sp < -1.5) spin(2.6);
      return true;
    }
    const ahead = room.space(1);
    if (ahead < 0.6 && this.t > 0.4 && room.space(-1) > 3 && this.t < 1.2) { this.phase = 'back'; return true; }
    v.control(1, clamp(err * 2, -1, 1), 0);
    if (sp < 7 && ahead > 0.3) shove(6);
    if (sp > -0.5) spin(Math.min(2.6, 1 + Math.abs(err) * 1.5));
    if (ahead < 0.3 && Math.abs(sp) < 1 && this.t > 1.6) return this.end();
    return true;
  }
  private end() { this.on = false; this.rest = 1; return false; }
}
