
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

type N = any;
const T: N = TSL;

export type Common = THREE.MeshStandardNodeMaterial & { litMap?: THREE.Texture | null;   litSpan?: number; litFill?: number };

let white: THREE.DataTexture | undefined;
function blank() {
  if (!white) {
    white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.colorSpace = THREE.SRGBColorSpace; white.magFilter = THREE.LinearFilter; white.minFilter = THREE.LinearMipmapLinearFilter; white.generateMipmaps = true; white.needsUpdate = true;
  }
  return white;
}

export function common<M extends Common>(m: M, fill: number, map?: THREE.Texture, span = 1): M {
  m.litMap = map ?? blank(); m.litSpan = span; m.litFill = fill;
  return m;
}

export const commonAlbedo = (): N => T.materialReference('litMap', 'texture').sample(T.uv().div(T.materialReference('litSpan', 'float'))).rgb;

export function commonFill(usual: number): N {
  const n = T.materialReference('litFill', 'float');
  n.value = usual;
  return n;
}

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const flat = (a: Attr | undefined, n: number) => !!a && !(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && a.itemSize === n;
const textured = (m: THREE.Material) => Object.values(m).some((v) => (v as THREE.Texture | null)?.isTexture === true);

export function clearGlass(geo: THREE.BufferGeometry, mat: THREE.Material): mat is THREE.MeshStandardMaterial {
  const m = mat as THREE.MeshStandardMaterial, A = geo.attributes, c = A.color as THREE.BufferAttribute | undefined;
  if (m.type !== 'MeshStandardMaterial' || !m.transparent || m.alphaTest > 0 || m.flatShading || m.wireframe || textured(m)) return false;
  if (!flat(A.position, 3) || !flat(A.normal, 3) || A.tangent || Object.keys(geo.morphAttributes).length) return false;
  return !c || (!(c as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && c.itemSize >= 3);
}

export function coated(mat: THREE.Material): boolean {
  const m = mat as THREE.MeshPhysicalMaterial;
  return m.type === 'MeshPhysicalMaterial' && !m.transparent && !(m.transmission > 0) && !m.iridescence && !m.anisotropy && !m.dispersion;
}
