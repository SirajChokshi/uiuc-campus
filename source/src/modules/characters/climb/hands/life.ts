import type * as THREE from 'three/webgpu';
import { fing, hand } from '../../rig.ts';

export const LIFE = 'hand_life';

export function lifeOf(m: THREE.Material | THREE.Material[] | undefined) {
  const x = (m as THREE.Material | undefined)?.userData?.[LIFE];
  return typeof x === 'number' && x > 0 ? Math.min(2, x) : 0;
}

export function asksLife(root: THREE.Object3D) {
  let yes = false;
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh && lifeOf((o as THREE.Mesh).material)) yes = true; });
  return yes;
}

export function keepHands(root: THREE.Object3D, M: THREE.Matrix4[]) {
  if (!asksLife(root)) return;
  for (const s of [0, 1]) M[fing(s)] = M[hand(s)].clone();
}
