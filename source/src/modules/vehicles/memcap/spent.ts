import type * as THREE from 'three';

export function spent(scene: THREE.Object3D) {
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.geometry = undefined!; m.material = undefined!; }
  });
  scene.clear();
}
