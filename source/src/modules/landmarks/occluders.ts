import * as THREE from 'three/webgpu';
import { addOccluder } from '../../core/occlusion.ts';
import { SURFACES } from './kit.ts';
import type { Verts } from './pack.ts';

const LEAST = 6;
const OPEN = new Set<number>([SURFACES.facade, SURFACES.foliage]);
const solid = new THREE.MeshBasicNodeMaterial();
solid.name = 'landmark-occluder';

export function makeOccluder(body: THREE.Mesh, v: Verts): THREE.Mesh | null {
  const { pos: P, srf, idx } = v, keep: number[] = [], least = 4 * LEAST * LEAST;
  for (let i = 0; i < idx.length; i += 3) {
    const ia = idx[i], a = ia * 3, b = idx[i + 1] * 3, c = idx[i + 2] * 3;
    if (OPEN.has(Math.round(srf[ia * 4]))) continue;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], wx = P[c] - P[a], wy = P[c + 1] - P[a + 1], wz = P[c + 2] - P[a + 2];
    const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
    if (nx * nx + ny * ny + nz * nz >= least) keep.push(ia, idx[i + 1], idx[i + 2]);
  }
  if (!keep.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', body.geometry.attributes.position);
  g.setIndex(new THREE.BufferAttribute(idx instanceof Uint16Array ? Uint16Array.from(keep) : Uint32Array.from(keep), 1));
  g.boundingBox = body.geometry.boundingBox; g.boundingSphere = body.geometry.boundingSphere;
  const o = new THREE.Mesh(g, solid);
  o.name = 'occluder'; o.matrixAutoUpdate = false; o.castShadow = o.receiveShadow = false;
  o.layers.mask = 0;
  o.raycast = () => {};
  addOccluder(o);
  return o;
}
