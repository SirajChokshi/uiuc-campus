import type * as THREE from 'three/webgpu';

export interface IndoorCascades { cams: THREE.Camera[]; splits: number[]; dirty: boolean }

export const indoorSun: {
  casts?: () => boolean | undefined;
  cascades?: () => IndoorCascades | null | undefined;
} = {};
