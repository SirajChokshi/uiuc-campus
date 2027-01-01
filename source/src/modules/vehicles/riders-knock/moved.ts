import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import { frameId, groundToRise, leaveSaddle, type MoverBody, type MoverStep, type RiderMover } from '../riders-shared/mover.ts';
import type { Car } from '../vehicle.ts';

const to = { x: 0, y: 0, z: 0 };

export class MovedRider {
  readonly id: string;
  b: MoverBody;
  private m: RiderMover;
  private v: Car;
  private at: V3;
  private ref: unknown;
  private live = true;
  private frame = '';
  private goal: [number, number, number] | null = null;
  private tried = false;
  private tries = 0;
  private off: { x: number; z: number } | null = null;
  private step: MoverStep = { avoid: false };
  private alive = () => this.live;

  constructor(m: RiderMover, id: string, v: Car, at: V3, ref: unknown) {
    this.m = m; this.id = id; this.v = v; this.at = at; this.ref = ref; this.frame = frameId(v);
    const had = m.get(id);
    if (had && (had.at !== at || had.tracked)) m.remove(id);
    this.b = m.of(id, () => ({ at, yaw: v.yaw, ref, alive: this.alive }));
    this.b.down = false;
    leaveSaddle(m, this.b, v);
  }

  private keep() {
    const b = this.m.get(this.id);
    if (b === this.b) return;
    if (b) this.m.remove(this.id);
    this.b = this.m.add({ id: this.id, at: this.at, yaw: this.b.yaw, ref: this.ref, alive: this.alive });
  }

  private clear() {
    const v = this.v, [fx, fz] = yawForward(v.yaw), dx = this.at.x - v.position.x, dz = this.at.z - v.position.z;
    const r = this.b.agent.halfWidth + 0.05;
    return Math.abs(dx * -fz + dz * fx) > v.spec.w / 2 + r || Math.abs(dx * fx + dz * fz) > v.spec.l / 2 + r;
  }

  fall(dx: number, dz: number, dt: number, air: number | undefined) {
    this.keep();
    const s = this.step, b = this.b;
    s.avoid = false; s.air = air; s.ignore = b.boarding;
    this.m.move(b, dx, dz, dt, s);
    if (b.boarding !== null && this.clear()) this.m.boarding(b, null);
    return b.hit;
  }

  lend() { if (this.m.get(this.id) === this.b) this.m.remove(this.id); }

  lie() { this.b.down = true; }

  room(dt: number) {
    this.keep();
    const b = this.b;
    if (b.boarding !== null) this.m.boarding(b, null);
    if (!this.tried) { this.tried = true; this.goal = groundToRise(this.m, b); }
    const g = this.goal;
    if (!g) return true;
    const dx = g[0] - this.at.x, dz = g[2] - this.at.z, d = Math.hypot(dx, dz);
    if (d < 0.05 || (this.tries += dt) > 1.2) { this.goal = null; return true; }
    const k = Math.min(d, 2 * dt) / d;
    this.m.move(b, dx * k, dz * k, dt, { avoid: false });
    if (b.hit && b.moved < 0.2 * d * k) { this.goal = null; return true; }
    return false;
  }

  hold(dt: number, yaw: number) {
    this.keep();
    this.b.yaw = yaw;
    if (this.off) {
      const dx = this.off.x - this.at.x, dz = this.off.z - this.at.z, d = Math.hypot(dx, dz);
      const k = d > 1e-4 ? Math.min(d, 2.5 * dt) / d : 0;
      this.m.move(this.b, dx * k, dz * k, dt, { avoid: false, ignore: this.b.boarding });
      if (d < 0.05 || this.b.hit || (this.tries += dt) > 0.6) {
        this.off = null;
        this.m.boarding(this.b, null);
      }
      return;
    }
    this.m.move(this.b, 0, 0, dt, { avoid: false });
  }

  up() { this.b.down = false; }

  walk(x: number, y: number, z: number, speed: number, dt: number) {
    this.keep();
    if (this.off) { this.hold(dt, this.b.yaw); return; }
    to.x = x; to.y = y; to.z = z;
    this.m.follow(this.b, to, speed, dt, { within: 0.08 });
  }

  fits(x: number, y: number, z: number) {
    to.x = x; to.y = y; to.z = z;
    return this.m.fits(to, this.b.agent, this.b.yaw, this.id);
  }

  spot(x: number, y: number, z: number) {
    to.x = x; to.y = y; to.z = z;
    if (this.m.fits(to, this.b.agent, this.b.yaw, this.id)) return { x, z };
    const f = this.m.free(to, this.b.agent, { search: 1, from: this.at, self: this.id });
    return f ? { x: f[0], z: f[2] } : null;
  }

  boarding() {
    this.keep();
    this.off = null;
    return this.m.boarding(this.b, this.frame);
  }

  swing(x: number, z: number, dt: number) {
    if (!this.live) return;
    this.keep();
    this.m.move(this.b, x - this.at.x, z - this.at.z, dt, { avoid: false, ignore: this.frame });
  }

  board() {
    this.keep();
    return this.m.board(this.b, this.frame);
  }

  stepOff(x: number, z: number) {
    this.keep();
    const f = this.m.get(this.frame) ? this.frame : null;
    if (this.b.aboard !== null) { this.b.aboard = null; this.m.sync(this.b); }
    this.b.boarding = f;
    this.off = { x, z }; this.tries = 0;
  }

  part() {
    if (this.m.get(this.id) !== this.b) return;
    if (this.b.aboard !== null) { this.b.aboard = null; this.m.sync(this.b); }
    if (this.b.boarding !== null && this.clear()) this.m.boarding(this.b, null);
  }

  remove() {
    this.live = false;
    if (this.m.get(this.id) === this.b) this.m.remove(this.id);
  }
}

export class MovedFrame {
  b: MoverBody;
  private m: RiderMover;
  private v: Car;
  private id: string;
  private step: MoverStep = { avoid: false, speed: 0 };
  rider: string | null = null;

  constructor(m: RiderMover, v: Car) {
    this.m = m; this.v = v; this.id = frameId(v);
    this.b = this.add();
  }

  private add() {
    const v = this.v;
    return this.m.add({ id: this.id, at: v.position, vehicle: v, yaw: v.yaw, ref: v, avoid: false, ai: false, alive: () => v.alive });
  }

  move(dx: number, dz: number, yaw: number, air: number, dt: number, ignoreRider: boolean, by: Car | null) {
    if (this.m.get(this.id) !== this.b || this.b.tracked) this.b = this.add();
    const s = this.step;
    s.yaw = yaw; s.air = air; s.ignore = by ? frameId(by) : ignoreRider ? this.rider : null;
    this.m.move(this.b, dx, dz, Math.max(dt, 1e-3), s);
    return this.b.hit;
  }

  letGo() {
    if (this.m.get(this.id) !== this.b) return;
    if (this.v.alive) this.m.release(this.id); else this.m.remove(this.id);
    if (this.v.alive) this.m.refresh();
  }
}
