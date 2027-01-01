import * as THREE from 'three/webgpu';
import { CHEST, SPINE } from '../rig.ts';

const Y = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), p = new THREE.Vector3(), p2 = new THREE.Vector3();
function by(poses: ArrayLike<number>, i: number, at: THREE.Vector3, r: THREE.Quaternion, o: THREE.Vector3) {
  r.set(poses[i], poses[i + 1], poses[i + 2], poses[i + 3]);
  o.copy(at).applyQuaternion(r); o.x += poses[i + 4]; o.y += poses[i + 5]; o.z += poses[i + 6];
}

export interface Worn { o: THREE.Object3D; at: THREE.Vector3 }

export function follow(w: Worn, body: THREE.Object3D, poses: ArrayLike<number>, row: number, size: number, lift: number, yaw: number) {
  const o = w.o;
  if (o.parent !== body) return false;
  by(poses, row + CHEST * 8, w.at, q, p); by(poses, row + SPINE * 8, w.at, q2, p2);
  q.slerp(q2, 0.4); p.lerp(p2, 0.4);
  turn.setFromAxisAngle(Y, yaw);
  p.applyQuaternion(turn).multiplyScalar(size);
  p.y += lift;
  o.position.copy(p);
  o.quaternion.copy(turn).multiply(q);
  o.updateMatrixWorld(true);
  return true;
}
