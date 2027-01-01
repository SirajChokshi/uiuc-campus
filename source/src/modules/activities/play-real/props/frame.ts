import { Box3, Matrix4, Quaternion, Vector3, type Material, type Mesh, type Object3D } from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import { wakeMatrix } from '../../../../core/matrices.ts';

const UP = new Vector3(0, 1, 0);
const M = new Matrix4(), N = new Matrix4(), B = new Box3(), P = new Vector3(), Q = new Quaternion(), S = new Vector3();

export interface Frame {
  x: number; y: number; z: number; yaw: number;
  size: V3;
  offset: Vector3; turn: Quaternion;
  back: { m: Matrix4; q: Quaternion } | null;
}

export function attached(o: Object3D, scene: Object3D) {
  for (let p: Object3D | null = o; p; p = p.parent) if (p === scene) return true;
  return false;
}
export function shown(o: Object3D) {
  for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

const airy = (m: Material | Material[]) => {
  const one = Array.isArray(m) ? m[0] : m;
  return !!one && one.transparent && (one.opacity < 0.6 || !one.depthWrite);
};

export function measure(o: Object3D, given?: V3): Frame | null {
  o.updateWorldMatrix(true, true);
  o.matrixWorld.decompose(P, Q, S);
  if (Math.max(Math.abs(S.x), Math.abs(S.y), Math.abs(S.z)) < 0.05) return null;
  const f = new Vector3(0, 0, 1).applyQuaternion(Q);
  let yaw = Math.atan2(f.x, f.z);
  if (Math.hypot(f.x, f.z) < 0.3) { f.set(1, 0, 0).applyQuaternion(Q); yaw = Math.atan2(-f.z, f.x); }
  const heading = new Quaternion().setFromAxisAngle(UP, yaw), origin = P.clone(), turn = Q.clone();
  const into = new Matrix4().compose(origin, heading, S.set(1, 1, 1)).invert();

  const all = new Box3(), firm = new Box3();
  let unfit = false;
  o.traverseVisible((c) => {
    const m = c as Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; count?: number };
    if (!m.isMesh || !m.geometry) return;
    if (m.isSkinnedMesh || (m.isInstancedMesh && (m.count ?? 0) > 1)) { unfit = true; return; }
    if (!m.geometry.boundingBox) m.geometry.computeBoundingBox();
    B.copy(m.geometry.boundingBox!).applyMatrix4(M.multiplyMatrices(into, m.matrixWorld));
    all.union(B);
    if (!airy(m.material)) firm.union(B);
  });
  if (unfit) return null;
  const box = firm.isEmpty() ? all : firm;
  let size: V3, cx = 0, cy = 0, cz = 0;
  if (given && given.x > 0 && given.y > 0 && given.z > 0) {
    size = { x: given.x, y: given.y, z: given.z };
    if (!box.isEmpty()) { cx = (box.min.x + box.max.x) / 2; cz = (box.min.z + box.max.z) / 2; cy = box.min.y; }
  } else {
    if (firm.isEmpty()) return null;
    size = { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z };
    cx = (box.min.x + box.max.x) / 2; cz = (box.min.z + box.max.z) / 2; cy = box.min.y;
  }
  const foot = new Vector3(cx, cy, cz).applyQuaternion(heading).add(origin);
  const inv = heading.clone().invert();
  let back: Frame['back'] = null;
  const parent = o.parent;
  if (parent && !parent.matrixWorld.equals(N.identity())) {
    parent.matrixWorld.decompose(P, Q, S);
    back = { m: parent.matrixWorld.clone().invert(), q: Q.clone().invert() };
  }
  return { x: foot.x, y: foot.y, z: foot.z, yaw, size, offset: new Vector3(-cx, -cy, -cz), turn: inv.multiply(turn), back };
}

export function carry(o: Object3D, f: Frame, at: V3, q: Quaternion) {
  P.copy(f.offset).applyQuaternion(q);
  P.x += at.x; P.y += at.y; P.z += at.z;
  Q.multiplyQuaternions(q, f.turn);
  if (f.back) { P.applyMatrix4(f.back.m); Q.premultiply(f.back.q); }
  o.position.copy(P); o.quaternion.copy(Q);
  touch(o);
}

export function touch(o: Object3D) { if (!o.matrixAutoUpdate) { o.updateMatrix(); o.matrixWorldNeedsUpdate = true; wakeMatrix(o); } }

export class Held {
  p = new Vector3(); q = new Quaternion(); s = new Vector3();
  keep(o: Object3D) { this.p.copy(o.position); this.q.copy(o.quaternion); this.s.copy(o.scale); return this; }
  put(o: Object3D) { o.position.copy(this.p); o.quaternion.copy(this.q); touch(o); }
  same(o: Object3D) { return this.placed(o) && this.turned(o) && this.sized(o); }
  placed(o: Object3D) { return this.p.distanceToSquared(o.position) < 1e-6; }
  turned(o: Object3D) { return Math.abs(this.q.dot(o.quaternion)) > 0.99999; }
  sized(o: Object3D) { return this.s.distanceToSquared(o.scale) < 1e-6; }
}
