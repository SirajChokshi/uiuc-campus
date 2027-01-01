import type * as THREE from 'three/webgpu';

export function foliageLight(env: { sunDirection: THREE.Vector3; lightDirection?: THREE.Vector3 } | undefined) {
  const sun = env?.sunDirection;
  return sun && sun.y < 0 && env.lightDirection ? env.lightDirection : sun;
}
