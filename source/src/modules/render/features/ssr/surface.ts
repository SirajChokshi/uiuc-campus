import * as THREE from 'three/webgpu';
import { setsSpecular } from '../../../../core/seamless/uber.ts';
import { T, mix, max, saturate, smoothstep, type N } from '../../tsl.ts';

const STOCK = (THREE.MeshStandardNodeMaterial.prototype as N).setupSpecular;

export function describeLobe(b: N, model: N) {
  const m = b.material;
  if (m.transparent || model.transmission) return;
  if (model.clearcoat === true) {
    const coat = saturate(T.clearcoat).toVar();
    T.metalness.assign(T.metalness.mul(coat.mul(0.45).oneMinus()));
    T.roughness.assign(mix(T.roughness, max(T.clearcoatRoughness, 0.045), coat.mul(0.75)));
  } else if (m.setupSpecular !== STOCK || setsSpecular(b)) {
    T.roughness.assign(max(T.roughness, smoothstep(0.55, 0.8, T.specularF90).oneMinus()));
  }
}
