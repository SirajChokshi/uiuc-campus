import type * as THREE from 'three/webgpu';

interface Shape { g: THREE.BufferGeometry; only: number[] }
const shapes = new WeakMap<THREE.Object3D, Shape>();
export const shapeCasters = (m: THREE.Mesh, g: THREE.BufferGeometry, only: number[]) => { shapes.set(m, { g, only }); };
export const shapeOf = (m: THREE.Mesh): Shape | undefined => shapes.get(m);

const cost = (m: THREE.Mesh) => {
  const s = shapes.get(m), g = s?.g ?? m.geometry, im = m as THREE.InstancedMesh;
  return (g.index?.count ?? g.attributes.position?.count ?? 0) * (s ? s.only.length : im.isInstancedMesh ? im.count : 1);
};

export function gatherOrder(ms: THREE.Mesh[]): THREE.Mesh[] {
  const key = new Map<THREE.Mesh, number>();
  for (const m of ms) {
    const g = m.geometry, im = m as THREE.InstancedMesh, a = im.isInstancedMesh ? im.instanceMatrix.array : null;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const r = g.boundingSphere!.radius * m.matrixWorld.getMaxScaleOnAxis() * (a ? Math.hypot(a[0], a[1], a[2]) : 1);
    key.set(m, r >= 1.2 || m.userData.glazing ? 0 : cost(m));
  }
  return ms.slice().sort((p, q) => key.get(p)! - key.get(q)!);
}
