import type * as THREE from 'three';

export function cloak(v: { object: THREE.Object3D }, on = true) {
  if (on) v.object.userData.cloaked = true; else delete v.object.userData.cloaked;
}
export const cloaked = (v: { object: THREE.Object3D }) => v.object.userData.cloaked === true;
