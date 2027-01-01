import type * as THREE from 'three/webgpu';

export const ownBody: { roots?: () => THREE.Object3D[] } = {};
export const folkShade: { meshes?: THREE.Object3D[]; again?: () => THREE.Object3D[] } = {};
