import { Euler, Matrix4, Quaternion } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { FirePose } from '../api.ts';
import type { BikePatch } from './layout.ts';

const m = new Matrix4(), t = new Matrix4(), e = new Euler(0, 0, 0, 'YXZ'), q = new Quaternion();

export class BikePose {
  readonly axes = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  x = 0; y = 0; z = 0;

  read(v: Vehicle) {
    const o = v.object, b = v as Vehicle & { pitch?: number; roll?: number };
    if (o.quaternion && (o.quaternion.w !== 1 || Math.abs(v.yaw) < 1e-3)) q.copy(o.quaternion); else q.setFromEuler(e.set(0, v.yaw, 0));
    m.makeRotationFromQuaternion(q);
    m.multiply(t.makeRotationFromEuler(e.set(b.pitch ?? 0, 0, b.roll ?? 0)));
    const k = m.elements, a = this.axes;
    a[0] = k[0]; a[1] = k[1]; a[2] = k[2]; a[3] = k[4]; a[4] = k[5]; a[5] = k[6]; a[6] = k[8]; a[7] = k[9]; a[8] = k[10];
    this.x = v.position.x; this.y = v.position.y; this.z = v.position.z;
  }

  fill(p: FirePose, yaw: number) { p.x = this.x; p.y = this.y; p.z = this.z; p.yaw = yaw; p.axes = this.axes; }

  world(x: number, y: number, z: number, out: V3) {
    const a = this.axes;
    out.x = this.x + a[0] * x + a[3] * y + a[6] * z;
    out.y = this.y + a[1] * x + a[4] * y + a[7] * z;
    out.z = this.z + a[2] * x + a[5] * y + a[8] * z;
    return out;
  }

  lay(list: readonly BikePatch[], floor: number) {
    const a = this.axes, lying = Math.abs(a[1]) > 0.6, up = a[1] > 0 ? 1 : -1;
    for (const p of list) {
      const r = p.rest;
      let x = r.x, y = r.y, z = r.z;
      if (lying && p.side === -up) x = -x;
      if (p.out && p.aim) { p.out.x = lying && p.side === -up ? -p.aim.x : p.aim.x; p.out.y = p.aim.y; p.out.z = p.aim.z; }
      if (p.part === 'spill') {
        const wx = a[0] * x + a[3] * y + a[6] * z, wz = a[2] * x + a[5] * y + a[8] * z, wy = (Number.isFinite(floor) ? floor : this.y) + 0.04 - this.y;
        x = a[0] * wx + a[1] * wy + a[2] * wz; y = a[3] * wx + a[4] * wy + a[5] * wz; z = a[6] * wx + a[7] * wy + a[8] * wz;
      } else if (Number.isFinite(floor)) {
        const h = this.y + a[1] * x + a[4] * y + a[7] * z - floor;
        if (h < 0.05) { const d = 0.05 - h; x += a[1] * d; y += a[4] * d; z += a[7] * d; }
      }
      p.at.x = x; p.at.y = y; p.at.z = z;
    }
  }
}
