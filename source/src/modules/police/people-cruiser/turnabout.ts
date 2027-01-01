
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Body, DriveGoal } from '../driver.ts';
import { clamp, type Path } from '../nav.ts';
import { sink } from '../npolice/contact.ts';

interface Car { x: number; z: number; yaw: number; speed: number; steer: number; hw: number; hl: number; path: Path | null; s: number; offroad: boolean; onRoad: boolean }
type Solid = (x: number, z: number) => boolean;

const CURL = 0.27;
const START = 1.9, DONE = 0.75;
const FWD = 5.5, BACK = 4;
const LONGEST = 9, LEGS = 6;

const near: Body[] = [];
const ghost: Body = { x: 0, z: 0, vx: 0, vz: 0, hw: 0, hl: 0, yaw: 0 };
const ease = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));

export class Turnabout {
  on = false;
  curl = 0;
  private side = 1;
  private dir = 1;
  private t = 0;
  private leg = 0;
  private legs = 0;
  private rest = 0;
  private half = 0;
  private ox = 0; private oz = 0; private ax = 0; private az = 0;
  private slack = 0;

  stop(rest = 0) { this.on = false; this.curl = 0; this.rest = rest; }

  private aim(c: Car) { const q = c.path!.at(c.s + 8); return yawFromDir(q.dx, q.dz); }

  step(c: Car, dt: number, goal: DriveGoal, left: number, bodies: readonly Body[], solid: Solid): boolean {
    this.curl = 0;
    if (!goal.turnabout || !c.path || (c.offroad && !c.onRoad)) { if (this.on) this.stop(); return false; }
    const err = wrapAngle(this.aim(c) - c.yaw);
    if (!this.on) {
      if (this.rest > 0) { this.rest -= dt; return false; }
      if (Math.abs(err) < START || left < 6 || c.path.len - c.s < 10) return false;
      const far = c.path.at(c.s + 20);
      if (Math.abs(wrapAngle(yawFromDir(far.dx, far.dz) - c.yaw)) < 1.4) return false;
      this.begin(c, err, goal, bodies, solid);
    }
    this.t += dt; this.leg += dt;
    if (Math.abs(err) < DONE) { this.stop(); return false; }
    if (err * this.side < 0 && Math.abs(err) < 2.4) { this.stop(0.5); return false; }
    if (this.t > LONGEST || this.legs > LEGS) { this.stop(4); return false; }
    this.gather(c, bodies);

    if (c.speed > FWD + 2.5) {
      c.speed = ease(c.speed, FWD, 13 * dt);
      c.steer = ease(c.steer, this.side * 0.25, dt * 3);
      return true;
    }
    const room = this.room(c, this.side, this.dir, 4, solid);
    const other = room < 1 ? this.room(c, this.side, -this.dir, 4, solid) : 0;
    if (room < 1 && (this.leg > 0.4 || room < 0.5)) {
      if (other >= 1) { this.dir = -this.dir; this.leg = 0; this.legs++; }
      else if (this.slack < 2) this.slack += 1;
      else { this.stop(3); return false; }
      c.speed = ease(c.speed, 0, 16 * dt);
    } else {
      const top = this.dir > 0 ? FWD : BACK, v = Math.min(top, 1.5 + room * 1.6) * this.dir;
      c.speed = ease(c.speed, v, (v * c.speed < 0 || Math.abs(v) < Math.abs(c.speed) ? 14 : 7) * dt);
    }
    c.steer = ease(c.steer, this.side * this.dir, dt * 6);
    this.curl = CURL;
    return true;
  }

  private begin(c: Car, err: number, goal: DriveGoal, bodies: readonly Body[], solid: Solid) {
    const q = c.path!.at(c.s);
    this.on = true; this.t = this.leg = this.legs = this.slack = 0; this.dir = 1;
    this.ox = q.x; this.oz = q.z; this.ax = q.dx; this.az = q.dz;
    this.half = Math.max(Math.abs(goal.left ?? 5), Math.abs(goal.right ?? 5)) + c.hw + 0.8;
    this.gather(c, bodies);
    this.half = Math.max(this.half, this.out(c, c.x, c.z, c.yaw) + 0.3);
    const score = (k: number) => {
      const f = this.room(c, k, 1, 14, solid);
      return f + (f < 14 ? this.room(c, k, -1, 5, solid) * 0.5 : 0) + (k === Math.sign(err) ? 0.8 : 0);
    };
    this.side = score(1) >= score(-1) ? 1 : -1;
  }

  private gather(c: Car, bodies: readonly Body[]) {
    near.length = 0;
    for (const b of bodies) if (Math.abs(b.x - c.x) < 20 && Math.abs(b.z - c.z) < 20) near.push(b);
  }

  private out(c: Car, x: number, z: number, yaw: number) {
    const [fx, fz] = yawForward(yaw), nx = -this.az, nz = this.ax;
    return Math.abs((x - this.ox) * nx + (z - this.oz) * nz) + c.hl * Math.abs(fx * nx + fz * nz) + c.hw * Math.abs(-fz * nx + fx * nz);
  }

  private room(c: Car, side: number, dir: number, most: number, solid: Solid) {
    let x = c.x, z = c.z, yaw = c.yaw;
    const lim = Math.max(this.half + this.slack, this.out(c, x, z, yaw));
    for (let k = 0.5; k <= most; k += 0.5) {
      yaw += side * CURL * 0.5;
      const [fx, fz] = yawForward(yaw);
      x += fx * 0.5 * dir; z += fz * 0.5 * dir;
      if (this.out(c, x, z, yaw) > lim + 0.01) return k - 0.5;
      for (const b of near) {
        const lead = b.stop ? 1 : 0.25, t = clamp(k / 5, 0, 1);
        let at = b;
        if (b.vx || b.vz) { ghost.x = b.x + b.vx * t; ghost.z = b.z + b.vz * t; ghost.hw = b.hw; ghost.hl = b.hl; ghost.yaw = b.yaw; at = ghost; }
        const now = sink(x, z, yaw, c.hw + 0.2, c.hl + lead, at);
        if (now > 0 && now > sink(c.x, c.z, c.yaw, c.hw + 0.2, c.hl + lead, at) + 0.01) return k - 0.5;
      }
      if (k % 1 === 0 && solid(x + fx * dir * (c.hl - 0.6), z + fz * dir * (c.hl - 0.6))) return k - 0.5;
    }
    return most;
  }
}
