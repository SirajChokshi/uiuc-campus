import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { DriverSpot } from '../../vehicles/cabinfit/api.ts';
import type { CamInput } from '../camera.ts';
import { clamp, damp, lerp, ramp, Spring } from '../camrig/math.ts';
import { comfort } from '../nsave/calm.ts';
import { still, type Bob } from './bob.ts';
import { Backing, Gaze, Give, Steady, wrap, type Ride } from './drive-motion.ts';
import { REAR, fitSeat, type Seat } from './drive-seat.ts';
import type { Held } from './foot.ts';

const PIVOT = 0.4;
const fitted = new WeakMap<object, { space: unknown; wheel: unknown; seat: Seat }>();

export class DriveEyes {
  private ctx: Ctx;
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private body = new THREE.Quaternion();
  private turn = new THREE.Quaternion();
  private at = new THREE.Vector3();
  private steady = new Steady(); private give = new Give(); private gaze = new Gaze(); private backing = new Backing();
  private rush = new Spring();
  private ride: Ride = { yaw: 0, pitch: 0, roll: 0, leanPitch: 0, leanRoll: 0, heave: 0, y: 0, speed: 0, accel: 0, lateral: 0, steer: 0, slip: 0, air: false, length: 4 };
  private of: Vehicle | null = null;
  private last = { yaw: 0, speed: 0, accel: 0, lateral: 0 };
  private now = { x: 0, y: 0, z: 0, down: 0, fov: 64 };
  seat: Seat | null = null;
  outside = false;
  readonly bob: Bob = still();

  constructor(ctx: Ctx) { this.ctx = ctx; }

  private fit(v: Vehicle, D: DriverSpot | undefined): Seat {
    const s = v.seat ?? { x: -0.37, y: v.size.y * 0.35, z: 0 }, head = { x: s.x, y: s.y + 0.7, z: s.z };
    const spot = D ?? { eye: [s.x, s.y + 0.65, s.z + 0.05] as const, turned: 0 }, key = spot.sight ?? spot.seat ?? v;
    let f = fitted.get(key);
    if (!f || f.space !== spot.space || f.wheel !== spot.wheel) fitted.set(key, (f = { space: spot.space, wheel: spot.wheel, seat: fitSeat(spot, head, v.size) }));
    return f.seat;
  }

  private feel(v: Vehicle, D: DriverSpot | undefined, dt: number, cut: boolean) {
    const r = this.ride, e = this.euler.setFromQuaternion(this.body, 'YXZ'), L = this.last;
    r.yaw = e.y; r.pitch = e.x; r.roll = e.z;
    r.leanPitch = D?.lean?.pitch ?? 0; r.leanRoll = D?.lean?.roll ?? 0; r.heave = D?.lean?.heave ?? 0;
    r.y = v.object.matrixWorld.elements[13]; r.speed = v.speed; r.steer = v.steer ?? 0; r.length = v.size.z;
    const h = v.kinematic ? undefined : v.handling;
    if (cut) { L.yaw = r.yaw; L.speed = r.speed; L.accel = L.lateral = 0; }
    else if (dt > 0) {
      L.accel += (clamp((r.speed - L.speed) / dt, -15, 15) - L.accel) * damp(6, dt);
      L.lateral += (clamp((wrap(r.yaw - L.yaw) / dt) * r.speed, -15, 15) - L.lateral) * damp(6, dt);
      L.yaw = r.yaw; L.speed = r.speed;
    }
    r.accel = h && Number.isFinite(h.accel) ? h.accel : L.accel;
    r.lateral = h && Number.isFinite(h.lateral) ? h.lateral : L.lateral;
    r.slip = h ? (h.driftAngle || 0) * ramp(0.1, 0.5, h.drift || 0) : 0;
    r.air = !!h?.airborne && h.airTime > 0.3;
    return r;
  }

  frame(dt: number, v: Vehicle, s: CamInput, rig: Held, cut: boolean) {
    const cam = this.ctx.camera, D = v.cabin?.driver?.(), inp = this.ctx.input;
    const back = (rig as Held & { view?: number }).view === 3;
    cut ||= this.of !== v;
    this.of = v;
    const S = (this.seat = this.fit(v, D)), N = this.now, k = cut ? 1 : damp(5, dt);
    N.x = lerp(N.x, S.x, k); N.y = lerp(N.y, S.y, k); N.z = lerp(N.z, S.z, k); N.down = lerp(N.down, S.down, k); N.fov = lerp(N.fov, S.fov, k);

    v.object.updateWorldMatrix(true, false);
    this.body.setFromRotationMatrix(v.object.matrixWorld);
    const r = this.feel(v, D, dt, cut), calm = comfort.shake ? 1 : 0.4;
    if (cut) this.gaze.reset();
    this.steady.update(r, dt, cut);
    this.give.update(r, dt, cut, calm);
    const inward = Math.abs(S.x) < 0.1 ? 1 : -Math.sign(S.x);
    const asked = (v.throttle ?? 0) < -0.1 || (!inp.blocked && inp.axis('back', 'forward') < -0.1);
    this.backing.update(v.speed, asked, r.steer, inward, dt, cut);
    const pace = ramp(12, 40, v.speed);
    const rush = cut ? this.rush.set(pace) : this.rush.to(pace, 0.8, dt);
    rig.reach = 0;

    this.outside = back && !S.rear;
    if (this.outside) {
      Object.assign(this.bob, still());
      return 64;
    }
    const B = this.bob;
    if (back) {
      this.place(0, S.rearY, N.z + REAR, r);
      cam.quaternion.setFromEuler(this.euler.set(-this.steady.pitch + S.rearAt - 0.02, r.yaw + Math.PI, -this.steady.roll));
      rig.yaw = wrap(r.yaw + Math.PI);
      B.x = B.y = B.z = B.amount = 0;
      return 70;
    }

    this.gaze.update(s.lookX, s.lookY, v.speed, !!inp.usingPad, dt);
    const G = this.gaze, free = 1 - ramp(0.1, 0.6, Math.abs(G.yaw) + Math.abs(G.pitch));
    const yaw = G.yaw + (this.give.turn + this.backing.turn) * free;
    const aside = ramp(0.4, 1.4, Math.abs(yaw));
    const down = lerp(N.down, 0.06, aside) + G.pitch;
    const over = ramp(1.3, 2.3, Math.abs(yaw));
    const R = S.room, c = Math.cos(yaw), n = Math.sin(yaw);
    const mx = clamp(this.give.x + inward * 0.12 * over, -R.left, R.right), my = clamp(this.give.y, -R.down, R.up), mz = clamp(-this.give.z, -R.ahead, R.back);
    this.place(N.x + mx, N.y + my, N.z + mz, r);
    cam.position.y += this.steady.lift;
    cam.quaternion.setFromEuler(this.euler.set(this.steady.pitch, r.yaw, this.steady.roll)).multiply(this.turn.setFromEuler(this.euler.set(-down, yaw, 0)));
    rig.yaw = wrap(r.yaw + yaw);
    B.x = this.give.x * c + this.give.z * n; B.y = this.give.y; B.z = this.give.z * c - this.give.x * n;
    B.phase = this.give.phase; B.amount = this.give.amount;
    return N.fov + rush * 4 * calm + this.backing.on * 6;
  }

  private place(x: number, y: number, z: number, r: Ride) {
    const h = y - PIVOT;
    this.at.set(x - h * r.leanRoll, y + x * r.leanRoll - z * r.leanPitch + r.heave, z + h * r.leanPitch);
    this.ctx.camera.position.copy(this.at.applyMatrix4(this.of!.object.matrixWorld));
  }
}
