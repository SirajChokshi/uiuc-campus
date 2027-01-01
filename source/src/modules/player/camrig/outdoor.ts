import * as THREE from 'three/webgpu';
import { wrapAngle } from '../../../core/geo.ts';
import { GROUP, RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { memberOf, type Body } from '../body.ts';
import { Cushion } from '../agility/view-cushion.ts';
import { framed } from '../agility/view-frame.ts';
import type { CamInput } from '../camera.ts';
import { kerbGap } from '../move-foot/alley.ts';
import { crowds } from '../ncam/curb.ts';
import { hullHit, type Clear, type Hull } from './boom.ts';
import { Drawn } from './drawn.ts';
import { Yield } from '../ncam/yield.ts';
import type { Focus } from './focus.ts';
import { MakeRoom } from './makeroom.ts';
import { clamp, damp, lerp, ramp } from './math.ts';
import { boomDir, Orbit, OUTDOORS } from './orbit.ts';
import { Dodge, liftOver, passes } from './traffic.ts';
import { Overlook } from '../ncam/parked.ts';
import { FallenView } from '../ncam/fallen.ts';

const UP = { x: 0, y: 1, z: 0 };

export class OutdoorView {
  private ctx: Ctx;
  private body: Body;
  private blocks: (c: RAPIER.Collider) => boolean;
  private ahead: Clear;
  readonly orbit = new Orbit();
  readonly drawn = new Drawn();
  readonly step = new MakeRoom();
  on = false;
  private drawnAge = 0;
  private keepSide = 1;
  private outOf = { x: 0, y: 0, z: 0 };
  private outTo = { x: 0, y: 0, z: 0 };
  private outAt = { x: 1e9, z: 0 };
  private axis = new THREE.Vector3();
  private aimAt = new THREE.Euler(0, 0, 0, 'YXZ');
  private dir = new THREE.Vector3();
  private line = new THREE.Vector3();
  private hull = new THREE.Vector3();
  private small = new RAPIER.Ball(0.12);
  private pin = new RAPIER.Ball(0.04);
  private dodge = new Dodge();
  private cushion = new Cushion();
  private overlook = new Overlook();
  private wide = new RAPIER.Ball(0.2);
  private raised = (from: V3, dir: V3, dist: number) => this.body.sweep(from, dir, dist, this.wide, GROUP.ground | GROUP.static | GROUP.vehicle, undefined, this.blocks);
  private aloft = (from: V3, dir: V3, dist: number) => this.body.sweep(from, dir, dist, this.wide, GROUP.ground | GROUP.static, undefined, this.blocks);
  private stood = { x: 0, y: 0, z: 0 };
  private slope = 0;
  private fought = -99;
  private give = new Yield();
  readonly fallen: FallenView;

  constructor(ctx: Ctx, body: Body, blocks: (c: RAPIER.Collider) => boolean, ahead: Clear) {
    this.ctx = ctx; this.body = body; this.blocks = blocks; this.ahead = ahead;
    this.fallen = new FallenView(ctx, (from, dir, dist) => body.sweep(from, dir, dist, this.small, GROUP.ground | GROUP.static, undefined, blocks));
    ctx.events.on('player:attack', () => { this.fought = ctx.time; this.step.reset(); });
  }

  get closed() { return !this.orbit.open; }

  reset() { this.on = false; this.keepSide = 1; this.step.reset(); this.dodge.reset(); this.fallen.reset(); }

  leave() { this.on = false; this.step.reset(); }

  private lens = new RAPIER.Ball(0.08);
  private least = (from: V3, dir: V3, dist: number) => this.body.sweep(from, dir, dist, this.lens, GROUP.ground | GROUP.static | GROUP.vehicle, undefined, this.blocks);
  centre(at: V3, yaw: number, pitch: number, want: number, dt: number, snap: boolean) {
    const free = this.ahead(at, boomDir(this.dir, yaw, Math.max(pitch, -0.12)), Math.min(want, 2.4));
    const k = ramp(1.5, 2.3, free);
    this.keepSide = snap ? k : this.keepSide + clamp(k - this.keepSide, -3 * dt, 2 * dt);
    return this.keepSide * this.fallen.side;
  }

  private seek = (from: V3, dir: V3, dist: number) => {
    let d = this.detour(from, dir, dist);
    if (this.drawn.count && d > 0) { const seen = this.drawn.cast(from, dir, d + 0.12); if (seen < d + 0.12) d = Math.max(0, seen - 0.12); }
    return d;
  };
  private sight = (from: V3, dir: V3, dist: number) => {
    const d = this.body.sweep(from, dir, dist, this.pin, GROUP.static | GROUP.vehicle, undefined, this.blocks);
    return this.drawn.cast(from, dir, d);
  };
  private outward = (at: V3, yaw: number, n: { x: number; z: number }) => {
    const bx = Math.sin(yaw), bz = Math.cos(yaw);
    const hit = this.ctx.physics.raycast({ x: at.x, y: at.y + 1.4, z: at.z }, { x: bx, y: 0, z: bz }, 1.2, GROUP.static);
    if (!hit) return false;
    const l = Math.hypot(hit.normal.x, hit.normal.z);
    if (l < 0.9) return false;
    n.x = hit.normal.x / l; n.z = hit.normal.z / l;
    return -(n.x * bx + n.z * bz) > 0.75;
  };
  private way = (at: V3, x: number, z: number, most: number) => {
    const back = this.ctx.physics.raycast({ x: at.x, y: at.y + 1.4, z: at.z }, { x: -x, y: 0, z: -z }, 1.6, GROUP.static | GROUP.vehicle);
    if (!back || memberOf(back.collider, GROUP.vehicle)) return 0;
    const to = { x, y: 0, z };
    const hit = this.ctx.physics.raycast({ x: at.x, y: at.y + 1, z: at.z }, to, most + 0.6, GROUP.static | GROUP.vehicle | GROUP.ped | GROUP.prop);
    if (hit) most = Math.min(most, hit.dist - 0.5);
    most = Math.min(most, this.drawn.cast({ x: at.x, y: at.y + 1.3, z: at.z }, to, most + 0.4) - 0.4 + 1e-6);
    if (most < 0.4) return 0;
    const road = (k: number) => kerbGap(this.ctx.geo, this.ctx.services.vehicles, at.x + x * k, at.z + z * k, at);
    const kerb = road(0) > 0;
    let y = at.y, ok = 0;
    for (let k = 0.25; k < most + 0.25; k += 0.25) {
      const px = at.x + x * k, pz = at.z + z * k, f = this.body.floorAt(px, y + 0.35, pz, 0.7);
      if (!f || f.y > at.y + 0.25 || f.collider.parent()?.isDynamic() || memberOf(f.collider, GROUP.vehicle) || (kerb && road(k) < 0.2) || !this.body.free(px, f.y, pz)) break;
      y = f.y; ok = k;
    }
    most = Math.min(most, ok);
    if (most < 0.4) return 0;
    for (const { item } of this.ctx.interactions?.active ?? []) {
      const q = typeof item.at === 'function' ? item.at() : item.at;
      if (q && Math.hypot(q.x - (at.x + x * most), q.z - (at.z + z * most)) > (item.radius ?? 2.5) - 0.2) return 0;
    }
    return most;
  };

  private outside(near: boolean, dt: number, snap: boolean, gathered: boolean) {
    const T = this.outTo, H = this.outOf, A = this.outAt, g = this.axis;
    if (!near) { T.x = T.z = 0; A.x = 1e9; }
    else if (gathered || Math.abs(A.x - g.x) + Math.abs(A.z - g.z) > 0.03) {
      A.x = g.x; A.z = g.z;
      this.drawn.clearOf(g, T);
      const m = Math.hypot(T.x, T.z);
      if (m > 0) { const k = this.ahead(g, this.line.set(T.x / m, 0, T.z / m), m) / m; T.x *= k; T.z *= k; }
    }
    const e = snap ? 1 : damp(10, dt);
    H.x += (T.x - H.x) * e; H.z += (T.z - H.z) * e;
    if (!near && Math.abs(H.x) + Math.abs(H.z) < 1e-3) H.x = H.z = 0;
    g.x += H.x; g.z += H.z;
  }

  private bodies: Hull[] = [];
  private bodyCount = 0;
  private q = new THREE.Quaternion();
  private forward = new THREE.Vector3();
  private detour = (from: V3, dir: V3, dist: number) => {
    let d = this.ahead(from, dir, dist);
    for (let i = 0; i < this.bodyCount; i++) d = hullHit(this.bodies[i], from, dir, d);
    return d;
  };
  private addBody(o: Vehicle, part: THREE.Object3D | null, z: number, hl: number) {
    const b = (this.bodies[this.bodyCount++] ??= { x: 0, y: 0, z: 0, yaw: 0, hw: 0, hl: 0, h: 0 });
    const p = part ? part.localToWorld(this.hull.set(0, 0, z)) : o.position;
    let yaw = o.yaw;
    if (part) { const f = this.forward.set(0, 0, -1).applyQuaternion(part.getWorldQuaternion(this.q)); yaw = Math.atan2(-f.x, -f.z); }
    b.x = p.x; b.y = o.position.y; b.z = p.z; b.yaw = yaw;
    b.hw = o.size.x * 0.5 + 0.15; b.hl = hl + 0.15; b.h = o.size.y + 0.1;
  }
  private gatherBodies(at: V3) {
    this.bodyCount = 0;
    const near = this.ctx.services.vehicles?.near(at.x, at.z, 14);
    if (!near) return;
    for (const o of near) {
      if (o.size.z < 2.8 || o.size.y < 1.3 || passes(o) || Math.abs(o.position.y - at.y) > 2 || !crowds(o, at)) continue;
      const rear = o.articulated ? o.object.children.find((c) => c.name === 'body_rear') : undefined;
      if (rear) { this.addBody(o, o.object, -o.size.z / 4, o.size.z / 4 + 0.3); this.addBody(o, rear, o.size.z / 4, o.size.z / 4 + 0.3); }
      else this.addBody(o, null, 0, o.size.z * 0.48);
    }
  }

  place(dt: number, s: CamInput, goal: V3, height: number, yaw: number, side: number, pitch: number, len: number, room: number, reach: number,
    wasClosed: boolean, turnRate: number, vel: V3, fov: number, busy: boolean, snap: boolean) {
    const cam = this.ctx.camera, inp = this.ctx.input, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const O = this.orbit;
    if (snap || !this.on) this.cushion.reset();
    if (!snap && !this.on) { this.overlook.reset(); O.adopt(reach, yaw); this.outOf.x = this.outOf.z = 0; this.outAt.x = 1e9; }
    const rise = this.overlook.update(dt, busy ? undefined : this.ctx.services.vehicles?.all, s.target, height, yaw, pitch, len, turnRate, room, this.aloft, snap);
    const aloft = this.overlook.over;
    if (aloft) {
      pitch += rise;
      this.line.set(goal.x + Math.cos(yaw) * side, height, goal.z - Math.sin(yaw) * side);
      room = this.aloft(this.line, boomDir(this.dir, yaw, pitch), len);
    }
    const ledge = framed(this.ctx)?.ledge;
    if (ledge) {
      const over = ledge.update(dt, this.line.set(goal.x + Math.cos(yaw) * side, height, goal.z - Math.sin(yaw) * side), vel, !s.grounded && !busy && !aloft && vel.y < -1, yaw, pitch, len, this.ahead, snap || !this.on);
      if (over > 0) { pitch += over; room = this.ahead(this.line, boomDir(this.dir, yaw, pitch), len); }
    }
    this.slope = pitch; this.stood.x = s.target.x; this.stood.y = s.target.y + 1.2; this.stood.z = s.target.z;
    this.drawnAge += dt;
    this.give.gather(this.ctx.services.vehicles?.all, s.target, vel);
    if (this.give.count) room = this.give.limit(this.line.set(goal.x, height, goal.z), boomDir(this.dir, yaw, pitch), room);
    const near = room < OUTDOORS.need + 0.6 || O.bent || O.soon || wasClosed;
    let gathered = false;
    if (near) {
      this.gatherBodies(s.target);
      if (this.drawn.stale(s.target) || this.drawnAge > 2) { this.drawn.gather(this.ctx.scene, s.target); this.drawnAge = 0; gathered = true; }
    } else { this.bodyCount = 0; this.drawn.warm(this.ctx.scene, s.target); }
    this.axis.set(goal.x, height, goal.z);
    this.outside(near && (O.bent || room < OUTDOORS.need || O.soon), dt, snap, gathered);
    const A = framed(this.ctx);
    if (A) {
      const free = !busy && !this.ctx.services.skate?.riding && !(this.ctx.services.player as { knocked?: number } | undefined)?.knocked;
      this.cushion.update(goal, dt, free);
      this.cushion.carry(this.axis, Math.cos(yaw) * side, -Math.sin(yaw) * side, free ? ramp(1.6, 2.6, room) * (1 - O.mix) : 0, this.ahead);
    }
    const bx = -this.outOf.x, bz = -this.outOf.z;
    O.bs = -fz * bx + fx * bz; O.bb = -fx * bx - fz * bz; O.bu = clamp(s.target.y + 1.48 - height, -0.15, 0.15);
    O.vx = vel.x; O.vz = vel.z; O.fov = fov; O.aspect = cam.aspect || 16 / 9;
    O.tuck.clear = busy || this.give.count || Math.abs(side) > 0.8 ? null : aloft ? this.aloft : this.raised;
    O.tuck.may = vel.x * vel.x + vel.z * vel.z > 0.5;
    reach = O.update(dt, this.axis, side, yaw, pitch, len, room, turnRate,
      this.give.around(aloft ? this.aloft : this.seek), this.sight, aloft ? this.aloft : this.least, OUTDOORS, snap, aloft ? this.aloft : this.ahead);
    this.on = true;
    cam.position.copy(this.axis).add(O.at);
    const idle = !s.strafe && !inp.held('forward') && !inp.held('back') && !inp.held('left') && !inp.held('right');
    const P = this.ctx.services.player;
    this.step.update(dt, s.target, yaw, s.lookX, room, idle && s.grounded && !snap && !inp.blocked && !busy
      && this.ctx.time - this.fought > 4 && P?.mode === 'foot' && !this.ctx.services.skate?.riding && this.bodyCount === 0, this.way, this.outward);
    return reach;
  }

  aim(yaw: number, boom: number, reach: number, focus: Focus, viewFov: number) {
    if (this.on) { this.cushion.aim(this.ctx.camera); viewFov += (framed(this.ctx)?.widen ?? 0) * (focus.showing ? 1 - focus.weight : 1); }
    const cam = this.ctx.camera;
    if (!this.on) return viewFov;
    const straight = this.orbit.tuck.straighten(this.orbit.at, yaw, this.orbit.corner.slip, 1 - this.orbit.mix);
    if (straight) cam.rotateOnWorldAxis(THREE.Object3D.DEFAULT_UP, straight);
    viewFov += this.orbit.widen * (focus.showing ? 1 - 0.6 * focus.weight : 1);
    if (reach >= 0.05) {
      const f = cam.getWorldDirection(this.forward), q = this.stood;
      const tip = this.overlook.tip(Math.asin(clamp(-f.y, -1, 1)), this.slope, Math.atan2(cam.position.y - q.y, Math.max(0.3, Math.hypot(cam.position.x - q.x, cam.position.z - q.z))));
      if (tip) cam.rotateX(tip);
    }
    if (this.orbit.take > 0) {
      const O = this.orbit, e = this.aimAt.setFromQuaternion(cam.quaternion, 'YXZ');
      const plain = reach < 0.05 ? boom : -e.x, turn = reach < 0.05 ? 0 : wrapAngle(e.y - yaw);
      let down = O.down;
      if (focus.showing) {
        const span = Math.max(1, Math.hypot(focus.at.x - cam.position.x, focus.at.z - cam.position.z));
        down = lerp(down, Math.min(down, Math.atan2(cam.position.y - focus.at.y, span) + 0.2), focus.weight);
      }
      cam.quaternion.setFromEuler(e.set(-lerp(plain, down, O.take), yaw + lerp(turn, O.lean, O.take), 0, 'YXZ'));
    }
    this.fallen.aim(cam, viewFov, reach, focus.showing ? 1 - focus.weight : 1);
    return viewFov;
  }

  over(dt: number, reach: number, v: Vehicle | null, vel: V3, indoors: boolean, snap: boolean) {
    if (indoors || reach <= 0.8) { this.dodge.reset(); return 0; }
    const cam = this.ctx.camera, all = this.ctx.services.vehicles?.all;
    let goal = 0;
    if (all) for (let i = 0; i < all.length; i++) {
      const o = all[i];
      if (o === v || !passes(o) || Math.abs(o.position.x - cam.position.x) > 30 || Math.abs(o.position.z - cam.position.z) > 30) continue;
      goal = Math.max(goal, liftOver(o, cam.position, vel.x, vel.z));
    }
    let up = this.dodge.update(goal, dt, snap);
    if (up > 0) { up = this.body.sweep(cam.position, UP, up, this.small, GROUP.static, undefined, this.blocks); cam.position.y += up; }
    return up;
  }
}
