import * as THREE from 'three/webgpu';
import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';
import { Boom, hullHit, type Clear, type Hull } from '../camrig/boom.ts';
import type { Drawn } from '../camrig/drawn.ts';
import { clamp, damp, ramp } from '../camrig/math.ts';
import { Dodge, liftOver, passes } from '../camrig/traffic.ts';

const SOLID = GROUP.ground | GROUP.static | GROUP.vehicle;
const UP = { x: 0, y: 1, z: 0 };
const GAP = 0.15;
const HIDE = 0.75, SHOW = 1.15;
const NEAREST = 2, FARTHEST = 6;
const PAST = 1.5;
const AROUND = [0, 1.2, -1.2, 2.4, -2.4];

export class RearView {
  hides = false;
  reach = 0;
  private ctx: Ctx;
  private body: Body;
  private blocks: (c: RAPIER.Collider) => boolean;
  private drawn: Drawn | null;
  private ball = new RAPIER.Ball(0.2);
  private small = new RAPIER.Ball(0.12);
  private boom = new Boom();
  private dodge = new Dodge();
  private hulls: Hull[] = [];
  private count = 0;
  private side = 0;
  private age = 0;
  private fronts = false;
  private root = new THREE.Vector3();
  private from = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private at = new THREE.Vector3();
  private off = { x: 0, y: 0, z: 0 };
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(ctx: Ctx, body: Body, blocks: (c: RAPIER.Collider) => boolean, drawn: Drawn | null) {
    this.ctx = ctx; this.body = body; this.blocks = blocks; this.drawn = drawn;
  }

  private walls: Clear = (from, dir, dist) => this.body.sweep(from, dir, dist, this.ball, SOLID, undefined, this.blocks);
  private thin: Clear = (from, dir, dist) => this.seen(from, dir, this.body.sweep(from, dir, dist, this.small, SOLID, undefined, this.blocks));
  private clear: Clear = (from, dir, dist) => this.seen(from, dir, this.walls(from, dir, dist));

  private seen(from: V3, dir: V3, d: number) {
    for (let i = 0; i < this.count; i++) d = hullHit(this.hulls[i], from, dir, d);
    if (this.fronts && this.drawn && d > 0) {
      const hit = this.drawn.cast(from, dir, d + GAP);
      if (hit < d + GAP) d = Math.max(0, hit - GAP);
    }
    return d;
  }

  private walled(at: V3, yaw: number) {
    for (const turn of AROUND) if (this.body.sweep(at, this.boom.aim(this.dir, yaw + turn, 0), 4.5, this.small, GROUP.static, undefined, this.blocks) < 4.5) return true;
    return false;
  }

  private gather(at: V3) {
    this.count = 0;
    const near = this.ctx.services.vehicles?.near?.(at.x, at.z, 12);
    if (!near) return;
    for (const o of near) {
      if (o.size.z < 2.8 || o.size.y < 1.3 || o.articulated || passes(o) || Math.abs(o.position.y - at.y) > 2) continue;
      const b = (this.hulls[this.count++] ??= { x: 0, y: 0, z: 0, yaw: 0, hw: 0, hl: 0, h: 0 });
      b.x = o.position.x; b.y = o.position.y; b.z = o.position.z; b.yaw = o.yaw;
      b.hw = o.size.x * 0.5 + 0.1; b.hl = o.size.z * 0.48 + 0.1; b.h = o.size.y + 0.1;
    }
  }

  place(cam: THREE.Camera, dt: number, feet: V3, pivot: V3, yaw: number, pitch: number, len: number, shoulder: number, vel: V3, cut: boolean, low = 0) {
    const B = this.boom, D = this.drawn, root = this.root, from = this.from, dir = this.dir;
    len = clamp(len, NEAREST, FARTHEST);
    const down = clamp(pitch, -0.25, 0.8), rise = Math.max(0.04, down);
    const due = cut || B.due(dt);
    if (due) this.gather(feet);
    this.age += dt;
    if (D && due && this.ctx.scene && (D.stale(feet) || this.age > 2) && this.walled(pivot, yaw)) { D.gather(this.ctx.scene, feet); this.age = 0; }
    this.fronts = !!D?.count && Math.hypot(D.cx - feet.x, D.cz - feet.z) < 2.5;

    root.set(pivot.x, pivot.y, pivot.z);
    if (D && this.fronts) {
      const o = D.clearOf(root, this.off), m = Math.hypot(o.x, o.z);
      if (m > 1e-3) { dir.set(o.x / m, 0, o.z / m); root.addScaledVector(dir, this.body.sweep(root, dir, m, this.small, SOLID, undefined, this.blocks)); }
    }

    if (cut) B.reset();
    const lift = B.climb(root, yaw, rise, len, this.clear, dt, cut);
    const room = this.clear(root, B.aim(dir, yaw, rise + lift), len);

    const c = Math.cos(yaw), n = Math.sin(yaw);
    let want = shoulder * ramp(1.2, 2.2, room);
    const across = want > 0.01 || this.side > 0.01 ? Math.max(0, this.thin(root, this.at.set(c, 0, -n), Math.max(shoulder, this.side) + 0.15) - 0.15) : 0;
    want = Math.min(want, across);
    this.side = cut ? want : Math.min(across, this.side + (want - this.side) * damp(8, dt));
    from.set(root.x + c * this.side, root.y, root.z - n * this.side);
    let free = this.side > 0.01 ? this.clear(from, dir, len) : room;
    if (this.side > 0.01 && free > 0.1) {
      const l = this.at.copy(from).addScaledVector(dir, free).sub(root).length();
      if (this.thin(root, this.at.divideScalar(l), l) < l - 0.05) { this.side = 0; from.copy(root); free = room; }
    }

    const guess = cut ? free : B.foresee(from, yaw, rise + lift, len, free, 0, vel.x, vel.z, this.clear, dt);
    const l = (this.reach = B.follow(free, guess, dt, cut, len));
    this.hides = l < (this.hides && !cut ? SHOW : HIDE);
    if (this.hides) {
      cam.position.copy(root);
      cam.quaternion.setFromEuler(this.euler.set(-down * 0.6, yaw, 0));
      this.dodge.reset();
      return;
    }
    cam.position.copy(from).addScaledVector(dir, l);

    let up = 0;
    const all = this.ctx.services.vehicles?.all;
    if (all) for (let i = 0; i < all.length; i++) {
      const o = all[i];
      if (!passes(o) || Math.abs(o.position.x - cam.position.x) > 30 || Math.abs(o.position.z - cam.position.z) > 30) continue;
      up = Math.max(up, liftOver(o, cam.position, vel.x, vel.z));
    }
    up = this.dodge.update(up, dt, cut);
    if (up > 0) cam.position.y += this.body.sweep(cam.position, UP, up, this.small, GROUP.static, undefined, this.blocks);
    if (!this.body.underground) {
      const low = this.ctx.geo.height(cam.position.x, cam.position.z) + 0.25 - cam.position.y;
      if (low > 0) cam.position.y += this.body.sweep(cam.position, UP, low, this.small, GROUP.static, undefined, this.blocks);
    }

    const over = (cam.position.y - from.y) * 0.45 * (lift > 0 ? lift / Math.max(0.05, rise + lift) : 0);
    const past = PAST * ramp(1, 3, l) * (1 - 0.7 * low);
    cam.lookAt(this.at.set(from.x - n * past, from.y + over - 0.12 * low, from.z - c * past));
    if (down < rise) cam.rotateX(rise - down);
  }
}
