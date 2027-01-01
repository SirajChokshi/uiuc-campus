import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { GroundDressing } from './api.ts';
import { L } from './surfaces.ts';

type N = any;
const T = TSL as N;
const is = (layer: N, l: number) => T.abs(layer.sub(l)).lessThan(0.5);

export function dressGround(d: GroundDressing, mats: THREE.Material[], wet: N = T.float(0)) {
  for (const m of mats as THREE.MeshStandardNodeMaterial[]) {
    if (!m.colorNode) continue;
    const layer: N = T.varying(T.floor(T.floor(T.attribute('wcol', 'vec4').a.mul(255).add(0.5)).div(8).add(0.01))).setInterpolation('flat');
    const base = m.colorNode, specular = m.setupSpecular.bind(m);

    m.setupSpecular = () => {
      specular();
      const turf = T.select(is(layer, L.grass).or(is(layer, L.turf)).or(is(layer, L.crops)), T.float(1).sub(T.mul(wet, 0.5)), T.float(0));
      T.specularColor.assign(T.mix(T.specularColor, T.vec3(0.012), turf));
      T.specularColorBlended.assign(T.mix(T.specularColorBlended, T.vec3(0.012), turf));
      T.specularF90.assign(T.mix(T.specularF90, 0.15, turf));
    };
    m.colorNode = T.Fn(() => {
      const out = T.vec3(base).toVar();
      T.If(is(layer, L.grass), () => { out.assign(T.clamp(d({ color: out, at: T.positionWorld.xz }), 0, 1)); });
      return out;
    })();
    m.needsUpdate = true;
  }
}
