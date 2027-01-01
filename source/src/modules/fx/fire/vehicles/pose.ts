import { Euler, Matrix4, Quaternion } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { FirePose } from '../api.ts';

const PIVOT = 0.4;
const m = new Matrix4(), t = new Matrix4(), e = new Euler(0, 0, 0, 'YXZ'), q = new Quaternion();

export class BodyFrame {
  readonly axes = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
  x = 0; y = 0; z = 0;
  bend = 0;
  readonly rear = new Matrix4();

  read(v: Vehicle) {
    const o = v.object, b = v as Vehicle & { pitch?: number; roll?: number; heave?: number };
    if (o.quaternion && (o.quaternion.w !== 1 || Math.abs(v.yaw) < 1e-3)) q.copy(o.quaternion); else q.setFromEuler(e.set(0, v.yaw, 0));
    m.makeRotationFromQuaternion(q);
    t.makeRotationFromEuler(e.set(b.pitch ?? 0, 0, b.roll ?? 0));
    t.elements[13] = (b.heave ?? 0) + PIVOT * (1 - t.elements[5]);
    m.multiply(t);
    const k = m.elements, a = this.axes;
    a[0] = k[0]; a[1] = k[1]; a[2] = k[2]; a[3] = k[4]; a[4] = k[5]; a[5] = k[6]; a[6] = k[8]; a[7] = k[9]; a[8] = k[10];
    this.x = v.position.x + k[12]; this.y = v.position.y + k[13]; this.z = v.position.z + k[14];
    this.bend = 0;
    if (!v.trailer) return;
    this.rear.identity();
    const T = v.trailer as { bend: number; matrix?(m: Matrix4): Matrix4 };
    if (T.matrix) { this.bend = T.bend; T.matrix(this.rear); return; }
    for (const c of o.children) {
      if (c.name !== 'body_rear') continue;
      this.bend = 2 * Math.atan2(c.quaternion.y, c.quaternion.w);
      this.rear.compose(c.position, c.quaternion, c.scale);
      break;
    }
  }

  ahead(x: number, y: number, z: number, turn: number) {
    this.x += x; this.y += y; this.z += z;
    if (!turn) return;
    const a = this.axes, c = Math.cos(turn), s = Math.sin(turn);
    for (let i = 0; i < 9; i += 3) { const k = a[i]; a[i] = k * c + a[i + 2] * s; a[i + 2] = a[i + 2] * c - k * s; }
  }

  fill(p: FirePose, yaw: number) { p.x = this.x; p.y = this.y; p.z = this.z; p.yaw = yaw; p.axes = this.axes; }

  world(x: number, y: number, z: number, out: V3) {
    const a = this.axes;
    out.x = this.x + a[0] * x + a[3] * y + a[6] * z;
    out.y = this.y + a[1] * x + a[4] * y + a[7] * z;
    out.z = this.z + a[2] * x + a[5] * y + a[8] * z;
    return out;
  }
}
