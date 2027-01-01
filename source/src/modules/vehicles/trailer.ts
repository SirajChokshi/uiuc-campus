import { Matrix4, Quaternion, Vector3, Euler } from 'three';
import { wrapAngle, yawForward } from '../../core/geo.ts';

export interface Joint {
  z: number;
  axle: number;
  max: number;
}

const e = new Euler(0, 0, 0, 'YXZ'), v = new Vector3();

export class Trailer {
  bend = 0;
  tilt = 0;
  readonly joint: Joint;
  private ax = 0; private az = 0; private hx = 0; private hz = 0;
  private fresh = true;

  constructor(joint: Joint) { this.joint = joint; }

  get reach() { return this.joint.axle - this.joint.z; }
  get axle() { return [this.ax, this.az]; }

  reset() { this.fresh = true; this.bend = this.tilt = 0; }

  follow(x: number, z: number, yaw: number) {
    const [fx, fz] = yawForward(yaw), J = this.joint, R = this.reach;
    const hx = x - fx * J.z, hz = z - fz * J.z;
    const moved = Math.hypot(hx - this.hx, hz - this.hz), ahead = (hx - this.hx) * fx + (hz - this.hz) * fz;
    this.hx = hx; this.hz = hz;
    if (this.fresh || moved > 8) { this.fresh = false; this.bend = 0; }
    else {
      const dx = hx - this.ax, dz = hz - this.az;
      const want = ahead < -1e-4 ? this.bend * Math.exp(ahead / (R * 0.8)) : Math.hypot(dx, dz) > 0.1 ? wrapAngle(Math.atan2(-dx, -dz) - yaw) : this.bend;
      this.bend = Math.min(J.max, Math.max(-J.max, want));
    }
    const [bx, bz] = yawForward(yaw + this.bend);
    this.ax = hx - bx * R; this.az = hz - bz * R;
  }

  matrix(out: Matrix4, share = 1) {
    const z = this.joint.z;
    out.makeRotationFromEuler(e.set(this.tilt * share, this.bend * share, 0));
    v.set(0, 0, -z).applyMatrix4(out);
    return out.setPosition(v.x, v.y, v.z + z);
  }

  pose(pos: Vector3, rot: Quaternion) { this.matrix(M4).decompose(pos, rot, ONE); }
}
const M4 = new Matrix4(), ONE = new Vector3();
