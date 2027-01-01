import * as THREE from 'three/webgpu';
import type { Arms } from '../types.ts';
import type { Profile } from './profile.ts';

export class Limb3 {
  shoulder = new THREE.Vector3(); elbow = new THREE.Vector3(); wrist = new THREE.Vector3();
  upper = new THREE.Quaternion(); fore = new THREE.Quaternion(); hand = new THREE.Quaternion();
  twist = 0;
}
export interface Linked extends Arms {
  readonly limbs: readonly [Limb3, Limb3];
  readonly rooted: Float32Array;
  tether: number;
  readonly girth: readonly [number, number, number];
  readonly profile: Profile;
}
export const linked = (a: Arms | null | undefined): Linked | null => (a && 'limbs' in a ? (a as Linked) : null);
