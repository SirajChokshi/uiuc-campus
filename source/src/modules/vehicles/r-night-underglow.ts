import type * as THREE from 'three/webgpu';

export interface GroundGlow {
  mesh: THREE.Mesh;
  hue: { value: THREE.Color };
  strength: { value: number };
  fit: { mid: number; coreX: number; coreZ: number; halfX: number; halfZ: number; track: number; hub: number; fore: number; aft: number; r: number; half: number };
  steer: number;
}

export const groundGlows = new Set<GroundGlow>();
