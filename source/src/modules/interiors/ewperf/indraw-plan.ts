
import type * as THREE from 'three/webgpu';

export function planDraw(mesh: THREE.InstancedMesh) {
  (mesh as THREE.InstancedMesh & { planDraw?: boolean }).planDraw = true;
}
