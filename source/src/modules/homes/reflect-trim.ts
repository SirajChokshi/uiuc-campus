
import * as THREE from 'three/webgpu';

export const MARGIN = 1.5;
export const YARD = 8;
export const SPECK = 0.03;

const SHELL = /_shell|_ceiling/;
const nameOf = (o: THREE.Object3D): string => o.userData.name ?? o.name;
const box = new THREE.Box3(), near = new THREE.Box3(), yard = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3();

function bounds(m: THREE.Mesh) {
  const im = m as THREE.InstancedMesh;
  if (im.isInstancedMesh) {
    if (!im.boundingBox) im.computeBoundingBox();
    return im.boundingBox ? box.copy(im.boundingBox).applyMatrix4(m.matrixWorld) : null;
  }
  const g = m.geometry;
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox ? box.copy(g.boundingBox).applyMatrix4(m.matrixWorld) : null;
}

export function spare(root: THREE.Object3D, at: THREE.Vector3, min: THREE.Vector3, max: THREE.Vector3): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  near.set(min, max).expandByScalar(MARGIN); yard.set(min, max).expandByScalar(YARD);
  const walk = (o: THREE.Object3D, inside: boolean, shell: boolean) => {
    if (!o.visible) return;
    const n = nameOf(o);
    if (n.startsWith('shadow_proxy')) { out.push(o); return; }
    inside ||= n === 'interior'; shell ||= SHELL.test(n);
    const m = o as THREE.Mesh;
    if (m.isMesh && !shell && m.frustumCulled && !m.children.length && bounds(m)) {
      box.getCenter(mid); box.getSize(size);
      if (!box.intersectsBox(inside ? near : yard) || size.length() / 2 < SPECK * mid.distanceTo(at)) { out.push(o); return; }
    }
    for (const c of o.children) walk(c, inside, shell);
  };
  walk(root, false, false);
  return out;
}

export function spared(off: ReadonlySet<THREE.Object3D>, o: THREE.Object3D | null) {
  for (; o; o = o.parent) if (off.has(o)) return true;
  return false;
}
