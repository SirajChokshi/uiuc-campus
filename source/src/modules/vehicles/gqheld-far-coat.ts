
import * as THREE from 'three';
import type { Skin } from './material.ts';

const COATED = /^livery(_[a-z0-9]+)?$/;
const coats = new WeakMap<object, number>();

const livery = (m: THREE.Material | undefined) => !!m && COATED.test(m.name) && !/edge/.test(m.name);

export function keepCoat(scene: THREE.Object3D, coat: number): number {
  let k = Math.max(coat, coats.get(scene) ?? 0);
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
    if ((o as THREE.Mesh).isMesh && livery(m) && !m!.transparent) k = Math.max(k, m!.clearcoat ?? 0);
  });
  if (k) coats.set(scene, k);
  return k;
}

export const coatOf = (scene: THREE.Object3D, m: THREE.MeshPhysicalMaterial): number =>
  m.clearcoat || (livery(m) ? coats.get(scene) ?? 0 : 0);

export function textured(scene: THREE.Object3D): boolean {
  let found = false;
  scene.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if ((o as THREE.Mesh).isMesh && m && !m.alphaTest && (m.map || m.roughnessMap || m.normalMap)) found = true;
  });
  return found;
}

export function bareSkin(): Skin {
  const map = new THREE.DataTexture(new Uint8Array(16).fill(255), 2, 2);
  Object.assign(map, { colorSpace: THREE.SRGBColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
  return { map, orm: null, normal: null, ao: false, alphaTest: 0, double: false, finish: true };
}

export const mergedCoat = (coat: number, rough: number, metal: number) => (rough < 0.6 && metal < 0.4 ? coat : 0);
