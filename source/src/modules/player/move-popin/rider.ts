import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Character, RideFit } from '../../characters/api.ts';
import { showArms, type OwnArms } from '../../characters/move-popin/arms.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, damp, lerp, ramp } from '../camrig/math.ts';

type Ride = Vehicle & { model?: { fit?: RideFit; surface?: readonly number[] }; roll?: number; pitch?: number; rider?: Character | null; riderMine?: boolean };

const GIVEN_DOWN = 0.14, GIVEN_FOV = 68, DOWN = 0.26, FOV = 80;
const HALF = Math.tan((FOV / 2) * THREE.MathUtils.DEG2RAD);
const LOW = 0.72, TOP = 0.5, BOTTOM = 0.9;
const REACH = 0.56, DRAW = 0.22;
const LEAN = 0.5, MOST = 0.32;
const DROP = DOWN + Math.atan(LOW * HALF);

const UP = THREE.Object3D.DEFAULT_UP, Z = new THREE.Vector3(0, 0, 1);
const e = new THREE.Euler(0, 0, 0, 'YXZ'), mid = new THREE.Vector3(), off = new THREE.Vector3(), hub = new THREE.Vector3(), axis = new THREE.Vector3();
const ends = [new THREE.Vector3(), new THREE.Vector3()], q = new THREE.Quaternion(), view = new THREE.Quaternion();

export class RiderEye {
  on = false;
  private v: Ride | null = null;
  private asked = new THREE.Vector3();
  private lean = 0; private turn = 0; private free = 1;
  private arms: OwnArms = { camera: null!, eye: new THREE.Vector3(), ahead: new THREE.Quaternion(), frame: new THREE.Quaternion(), fit: null!, seat: [0, 0, 0], steer: 0 };

  seat(p: V3, vehicle: Vehicle, aside: number, dt: number, back: boolean, cut: boolean) {
    const v = vehicle as Ride, fit = v.model?.fit, seat = v.model?.surface;
    this.on = !back && (v.kind === 'bike' || v.kind === 'scooter') && !!fit?.hand && !!seat;
    if (!this.on || !fit || !seat) { if (this.v) { this.v = null; showArms(null); } return false; }
    this.v = v;
    const A = this.arms, roll = v.roll ?? 0, steer = v.steer ?? 0, k = cut ? 1 : damp(6, dt);
    A.fit = fit; A.seat = seat; A.steer = steer;
    A.frame.setFromEuler(e.set(v.pitch ?? 0, 0, roll));
    this.free = 1 - ramp(0.1, 0.7, Math.abs(aside));
    this.lean += (MOST * Math.tanh((roll * LEAN) / MOST) - this.lean) * k;
    this.turn += (clamp(steer * 0.4, -0.04, 0.04) - this.turn) * k;

    const w = Math.abs(fit.hand[0]), y = seat[1] + fit.hand[1], z = seat[2] + fit.hand[2];
    const reach = Math.max(REACH, w / (0.62 * HALF * (16 / 9)) / Math.cos(DROP - DOWN));
    mid.set(seat[0], y, z).applyQuaternion(A.frame);
    view.setFromEuler(e.set(-DOWN, 0, this.lean)).invert();
    off.set(0, Math.sin(DROP) * reach, Math.cos(DROP) * reach).applyAxisAngle(Z, this.lean).applyQuaternion(view);

    const st = fit.steer;
    if (st) { hub.set(seat[0] + st.at[0], seat[1] + st.at[1], seat[2] + st.at[2]); q.setFromAxisAngle(axis.set(0, Math.cos(st.rake), Math.sin(st.rake)), steer * 0.6); }
    else { hub.set(0, 0, 0); q.identity(); }
    for (let i = 0; i < 2; i++) ends[i].set(seat[0] + (i ? w : -w), y, z).sub(hub).applyQuaternion(q).add(hub).applyQuaternion(A.frame).sub(mid).applyQuaternion(view);
    const hi = ends[0].y > ends[1].y ? ends[0] : ends[1], lo = hi === ends[0] ? ends[1] : ends[0];
    const t = TOP * HALF, b = BOTTOM * HALF;
    const need = (hi.y - t * hi.z - (lo.y - b * lo.z)) / (b - t);
    off.z = clamp(need, off.z, off.z + DRAW);
    const least = hi.y + t * (off.z - hi.z), most = lo.y + b * (off.z - lo.z);
    off.y = least > most ? lerp(most, least, 0.6) : clamp(off.y, least, most);
    off.x += (hi.x + lo.x) / 2;
    mid.add(off.applyQuaternion(view.invert()));

    p.x = mid.x; p.y = mid.y; p.z = mid.z;
    this.asked.copy(mid).applyAxisAngle(UP, v.yaw).add(v.position);
    return true;
  }

  finish(cam: THREE.Camera, fov: number) {
    const v = this.v!, A = this.arms, c = cam.position;
    if (Math.hypot(c.x - this.asked.x, c.z - this.asked.z) < 0.01) c.y = this.asked.y + clamp((c.y - this.asked.y) * 0.25, -0.03, 0.03);
    e.setFromQuaternion(cam.quaternion);
    e.x -= DOWN - GIVEN_DOWN; e.y += this.turn * this.free; e.z = this.lean * this.free;
    cam.quaternion.setFromEuler(e);

    const r = v.rider && v.riderMine !== false ? v.rider.object : null;
    if (r?.parent) {
      A.camera = cam;
      r.parent.worldToLocal(A.eye.copy(this.asked));
      A.ahead.setFromEuler(e.set(e.x, v.yaw, this.lean)).premultiply(r.parent.getWorldQuaternion(q).invert());
    }
    showArms(r?.parent ? r : null, A);
    return fov + FOV - GIVEN_FOV;
  }
}
