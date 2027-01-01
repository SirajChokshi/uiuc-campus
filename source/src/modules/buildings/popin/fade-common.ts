import * as THREE from 'three/webgpu';
import { occlusion } from '../../../core/occlusion.ts';
import type { Fades } from '../../../core/popfade.ts';

export function noticed(fades: Fades, cam: THREE.Camera, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
  if (!fades.on) return false;
  const r = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2;
  if (!fades.sees((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, r)) return false;
  return !occlusion(cam)?.hidesBox(x0 - 1, y0 - 1, z0 - 1, x1 + 1, y1 + 1, z1 + 1);
}

export function noticedMesh(fades: Fades, cam: THREE.Camera, mesh: THREE.Mesh) {
  const b = mesh.geometry.boundingBox;
  return !!b && noticed(fades, cam, b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z);
}

export function standIn(src: THREE.Mesh, indices: Uint16Array | Uint32Array, like: THREE.BufferGeometry) {
  const g = new THREE.BufferGeometry(), names = Object.keys(src.geometry.attributes);
  for (const k of names) g.setAttribute(k, src.geometry.attributes[k]);
  g.setIndex(new THREE.BufferAttribute(indices, 1));
  g.boundingBox = like.boundingBox; g.boundingSphere = like.boundingSphere;
  const mesh = new THREE.Mesh(g, src.material);
  mesh.name = 'buildings-fade';
  mesh.receiveShadow = src.receiveShadow; mesh.castShadow = false;
  mesh.matrixAutoUpdate = false; mesh.matrix.copy(src.matrix); mesh.matrixWorld.copy(src.matrixWorld);
  mesh.raycast = () => {};
  const free = () => {
    mesh.removeFromParent();
    mesh.dispose();
    for (const k of names) g.deleteAttribute(k);
    g.dispose();
  };
  return { mesh, free };
}
