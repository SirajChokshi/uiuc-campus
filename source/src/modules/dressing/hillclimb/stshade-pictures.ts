
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;

export function sharedPictures(make: (t: N, cutout: boolean) => { color: N; glow: N }) {
  const t: N = T.reference('material.picture', 'texture', null).sample(T.uv()), graphs = new Map<boolean, { color: N; glow: N }>();
  return (picture: THREE.Texture, cutout: boolean, o: THREE.MeshStandardNodeMaterialParameters) => {
    let g = graphs.get(cutout);
    if (!g) graphs.set(cutout, (g = make(t, cutout)));
    const m = Object.assign(new THREE.MeshStandardNodeMaterial(o), { picture });
    m.colorNode = g.color; m.emissiveNode = g.glow;
    return m as THREE.MeshStandardNodeMaterial;
  };
}
