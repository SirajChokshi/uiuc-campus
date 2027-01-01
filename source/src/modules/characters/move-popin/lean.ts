import { Euler, Quaternion, type Object3D } from 'three/webgpu';

const leans = new WeakMap<Object3D, Quaternion>(), e = new Euler(0, 0, 0, 'YXZ'), UPRIGHT = new Quaternion();

export function leanFrame(body: Object3D, pitch: number, roll: number) {
  let q = leans.get(body);
  if (!q) leans.set(body, (q = new Quaternion()));
  q.setFromEuler(e.set(pitch, 0, roll));
}

export const frameLean = (body: Object3D) => leans.get(body) ?? UPRIGHT;
