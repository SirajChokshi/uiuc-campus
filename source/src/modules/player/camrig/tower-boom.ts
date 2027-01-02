import { towerCrosses, towerEase, towerView } from '../../../core/band-tower-view.ts';
import { towerFloor } from '../../../core/band-tower-walk.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Clear } from './boom.ts';
import { clamp, damp } from './math.ts';

const SIGHT = 1.5, AHEAD = 0.5, EARLY = 4, OUT = 5, IN = 12, NEAR = 8, TILT = 0.75, ROOMY = 2.2;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class TowerBoom {
  private reach = 0;
  private on = false;
  private yaw = 0;
  private rate = 0;
  private last = [0, 0, 0];
  private lastEye = [0, 0, 0];
  private shown = [0, 0, 0];
  private seen = false;
  private eye = [0, 0, 0];
  private dir = [0, 0, 0];
  private ahead = [0, 0, 0];
  private turn = [0, 0, 0];
  private at = [0, 0, 0];
  private held = false;
  private tilt = 0;
  private from = { x: 0, y: 0, z: 0 };
  private line = { x: 0, y: 0, z: 0 };

  reset() { this.on = this.held = this.seen = false; this.rate = this.tilt = 0; }

  settle(cam: V3, feet: V3, o: readonly number[]) {
    if (!this.on) return false;
    const eye = this.eye, at = this.at;
    at[0] = cam.x - o[0]; at[1] = cam.y - o[1]; at[2] = cam.z - o[2];
    let moved = false;
    if (this.seen && !towerCrosses(eye, this.shown) && towerCrosses(this.shown, at)) {
      const dx = at[0] - eye[0], dy = at[1] - eye[1], dz = at[2] - eye[2];
      let lo = 0, hi = 1;
      for (let i = 0; i < 8; i++) {
        const k = (lo + hi) / 2;
        at[0] = eye[0] + dx * k; at[1] = eye[1] + dy * k; at[2] = eye[2] + dz * k;
        if (towerCrosses(this.shown, at)) hi = k; else lo = k;
      }
      at[0] = eye[0] + dx * lo; at[1] = eye[1] + dy * lo; at[2] = eye[2] + dz * lo;
      cam.x = o[0] + at[0]; cam.y = o[1] + at[1]; cam.z = o[2] + at[2];
      moved = true;
    }
    for (let i = 0; i < 3; i++) this.shown[i] = at[i];
    this.seen = true;
    return moved;
  }

  static weight(feet: V3, o: readonly number[]) {
    return 1 - clamp((Math.hypot(feet.x - o[0], feet.z - o[2]) - 3.5) / 3, 0, 1);
  }

  place(cam: V3, feet: V3, vel: V3, o: readonly number[], dt: number, snap: boolean, clear: Clear) {
    const eye = this.eye, dir = this.dir;
    eye[0] = feet.x - o[0]; eye[1] = feet.y + SIGHT - o[1]; eye[2] = feet.z - o[2];
    const l = Math.hypot(cam.x - feet.x, cam.y - feet.y - SIGHT, cam.z - feet.z);
    if (l < 0.05 || Math.hypot(eye[0], eye[2]) > NEAR + l) { this.reset(); return -1; }
    dir[0] = (cam.x - feet.x) / l; dir[1] = (cam.y - feet.y - SIGHT) / l; dir[2] = (cam.z - feet.z) / l;
    const yaw = Math.atan2(dir[0], dir[2]), fresh = snap || !this.on || Math.hypot(eye[0] - this.lastEye[0], eye[1] - this.lastEye[1], eye[2] - this.lastEye[2]) > 3 || towerCrosses(this.lastEye, eye);
    const spin = fresh || dt <= 0 ? 0 : clamp(wrap(yaw - this.yaw) / dt, -6, 6);
    this.rate = fresh ? 0 : this.rate + (spin - this.rate) * damp(Math.abs(spin) > Math.abs(this.rate) ? 40 : 10, dt);
    if (fresh) this.seen = false;
    this.yaw = yaw;
    this.align(yaw, l, dt, fresh);
    let hard = towerView(eye, dir, l);
    if (this.tilt) {
      this.from.x = feet.x; this.from.y = feet.y + SIGHT; this.from.z = feet.z;
      this.line.x = dir[0]; this.line.y = dir[1]; this.line.z = dir[2];
      hard = Math.min(hard, clear(this.from, this.line, hard));
    }
    const soft = towerEase(eye, dir, l), goal = Math.min(hard, soft, this.foresee(vel, l));
    if (fresh || (!this.held && goal >= l - 1e-4)) this.reach = goal;
    else if (goal < this.reach) this.reach = Math.max(goal, Math.min(soft, this.reach - Math.min(0.3, IN * dt, (this.reach - goal) * 0.6 + 3 * dt)));
    else this.reach = Math.min(goal, this.reach + Math.min(OUT * dt, (goal - this.reach) * damp(5, dt) + 0.4 * dt));
    this.reach = Math.min(this.reach, hard);
    const at = this.at;
    const put = () => { for (let i = 0; i < 3; i++) at[i] = eye[i] + dir[i] * this.reach; };
    put();
    if (!fresh && towerCrosses(this.last, at)) {
      let lo = 0, hi = this.reach;
      for (let i = 0; i < 8; i++) {
        this.reach = (lo + hi) / 2;
        put();
        if (towerCrosses(this.last, at)) hi = this.reach; else lo = this.reach;
      }
      this.reach = lo;
      put();
    }
    for (let i = 0; i < 3; i++) { this.last[i] = at[i]; this.lastEye[i] = eye[i]; }
    this.on = true;
    this.held = this.reach < l - 1e-3;
    if (!this.held && !this.tilt) return -1;
    cam.x = o[0] + at[0]; cam.y = o[1] + at[1]; cam.z = o[2] + at[2];
    return this.reach;
  }

  private align(yaw: number, l: number, dt: number, fresh: boolean) {
    const dir = this.dir, d = this.turn, pitch = Math.asin(clamp(dir[1], -1, 1));
    const aim = (t: number) => {
      const c = Math.cos(pitch + t);
      d[0] = Math.sin(yaw) * c; d[1] = Math.sin(pitch + t); d[2] = Math.cos(yaw) * c;
    };
    let sum = 0, weight = 0;
    for (let i = -6; i <= 4; i++) {
      const t = (i * TILT) / 6;
      aim(t);
      const k = Math.exp(4 * Math.min(ROOMY, towerEase(this.eye, d, l)) - 2 * Math.abs(t));
      sum += k * t; weight += k;
    }
    const goal = (sum / weight) * (1 - clamp((Math.hypot(this.eye[0], this.eye[2]) - 3.5) / 3, 0, 1));
    this.tilt = fresh ? goal : this.tilt + clamp((goal - this.tilt) * damp(4, dt), -dt, dt);
    if (Math.abs(this.tilt) < 1e-3 && Math.abs(goal) < 1e-3) this.tilt = 0;
    aim(this.tilt);
    for (let i = 0; i < 3; i++) dir[i] = d[i];
  }

  private foresee(vel: V3, l: number) {
    const eye = this.eye, dir = this.dir, a = this.ahead, d = this.turn;
    let best = l, y = eye[1] - SIGHT;
    a[0] = eye[0]; a[2] = eye[2];
    const floor = towerFloor(a[0], a[2], y), lift = floor === null ? 0 : y - floor;
    if (floor !== null) y = floor;
    for (let i = 1; i <= 8; i++) {
      const t = (AHEAD * i) / 8, x = a[0] + (vel.x * AHEAD) / 8, z = a[2] + (vel.z * AHEAD) / 8;
      const f = towerFloor(x, z, y);
      if (f !== null || floor === null) { a[0] = x; a[2] = z; if (f !== null) y = f; }
      a[1] = y + lift + SIGHT;
      const c = Math.cos(this.rate * t), s = Math.sin(this.rate * t);
      d[0] = dir[0] * c + dir[2] * s; d[1] = dir[1]; d[2] = dir[2] * c - dir[0] * s;
      best = Math.min(best, towerEase(a, d, l) + EARLY * t);
    }
    return best;
  }
}
