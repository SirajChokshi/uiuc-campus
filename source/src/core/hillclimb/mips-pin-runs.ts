import type * as THREE from 'three/webgpu';

export interface Run { readonly idx: Uint32Array;   readonly box: THREE.Box3 }

export interface Runs {
  readonly index: ArrayLike<number>;
  readonly runs: readonly Run[];
  readonly count: number;
}

export const runsOf = new WeakMap<THREE.Object3D, () => Runs>();
