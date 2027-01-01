import * as THREE from 'three/webgpu';

export const ROOMS_FIRST = -0.5;

interface Order { meshes: THREE.Mesh[]; on: boolean }
const orders = new WeakMap<THREE.Object3D, Order>();

function solid(m: THREE.Material & { transmission?: number }) {
  return !m.transparent && !(m.transmission! > 0) && m.depthTest && m.depthWrite && m.colorWrite && !m.stencilWrite
    && m.depthFunc === THREE.LessEqualDepth && (m.blending === THREE.NormalBlending || m.blending === THREE.NoBlending);
}

function roomsOf(model: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || mesh.renderOrder !== 0) return;
    if (![mesh.material].flat().every(solid)) return;
    for (let p: THREE.Object3D | null = mesh; p && p !== model.parent; p = p.parent) if ((p.userData.name ?? p.name) === 'interior') { out.push(mesh); break; }
  });
  return out;
}

export function orderRooms(model: THREE.Object3D | null | undefined, inside: boolean) {
  if (!model) return;
  let s = orders.get(model);
  if (!s) {
    if (!inside) return;
    orders.set(model, (s = { meshes: roomsOf(model), on: false }));
  }
  if (s.on === inside) return;
  s.on = inside;
  for (const m of s.meshes) m.renderOrder = inside ? ROOMS_FIRST : 0;
}
