import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;

const same = (a: THREE.Texture | null, b: THREE.Texture | null) => !!a && !!b && (a === b || (a.source === b.source && a.channel === b.channel && a.colorSpace === b.colorSpace
  && a.wrapS === b.wrapS && a.wrapT === b.wrapT && a.magFilter === b.magFilter && a.minFilter === b.minFilter && a.anisotropy === b.anisotropy
  && a.rotation === b.rotation && a.repeat.equals(b.repeat) && a.offset.equals(b.offset) && a.center.equals(b.center)));

export function sharedOrm(m: THREE.MeshStandardMaterial): number {
  const r = m.roughnessMap;
  if (!r?.isTexture) return 0;
  return (same(r, m.metalnessMap) ? 1 : 0) | (same(r, m.aoMap) ? 2 : 0);
}

const orm: N = T.materialReference('roughnessMap', 'texture');
const rough: N = T.materialReference('roughness', 'float').mul(orm.g);
const metal: N = T.materialReference('metalness', 'float').mul(orm.b);
const ao: N = orm.r.sub(1).mul(T.materialReference('aoMapIntensity', 'float')).add(1);

export function ormNodes(shared: number): { rough: N; metal: N | null; ao: N } {
  if (!shared) return { rough: T.materialRoughness, metal: null, ao: T.materialAO };
  return { rough, metal: shared & 1 ? metal : null, ao: shared & 2 ? ao : T.materialAO };
}
