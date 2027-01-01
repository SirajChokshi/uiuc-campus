import type * as THREE from 'three/webgpu';
import type { CharacterShade, CharacterShading } from '../../render/api.ts';
import { HEAD, type Rig } from '../rig.ts';
import { microTex } from '../shading.ts';

interface Piece { geometry: THREE.BufferGeometry; material: THREE.MeshStandardMaterial }
let by: CharacterShading | undefined;

export function useOuter(shading: CharacterShading | undefined) { by = shading; }

export async function offerOuter<P extends Piece>(pieces: P[] | undefined, root: THREE.Object3D, rig: Rig, extra?: Record<string, unknown>): Promise<P[] | null> {
  if (!pieces) return null;
  if (!by || Number(extra?.character_spec) >= 1 || !pieces.some((p) => p.geometry.userData.surf)) return pieces;
  const from: THREE.BufferGeometry[] = [];
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh, A = m.geometry?.attributes;
    if (m.isSkinnedMesh && A.position && A.normal && A.skinIndex && A.skinWeight) from.push(m.geometry);
  });
  if (from.length !== pieces.length) return pieces;
  pieces.forEach(({ geometry, material }, i) => { if (geometry.userData.surf) by!.dress(geometry, from[i], material, rig.rest[HEAD], microTex); });
  await by.close();
  return pieces;
}

export const outerShade = (geo: THREE.BufferGeometry, src: THREE.MeshStandardMaterial): CharacterShade | null => by?.shade(geo, src) ?? null;
