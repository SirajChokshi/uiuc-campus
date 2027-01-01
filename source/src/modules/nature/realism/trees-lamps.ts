
import * as TSL from 'three/tsl';
import type { N } from '../shading.ts';

const { float, max, mix, vec3, vec4, smoothstep, cameraViewMatrix, diffuseColor, positionViewDirection } = TSL as N;

export function lampLight({ lightDirection, lightColor, reflectedLight }: N, nl: N, leaf: N, open: N): N {
  const e = max(max(lightColor.r, lightColor.g), lightColor.b);
  const capped = lightColor.mul(float(7).div(e.add(7)));
  const rising = lightDirection.dot(cameraViewMatrix.mul(vec4(0, -1, 0, 0)).xyz);
  const spill = mix(float(1), float(0.7), smoothstep(0.1, 0.9, rising));
  const leafLight = capped.mul(spill).mul(mix(float(0.7), float(1), open));
  const facing = smoothstep(-0.6, 0.6, nl);
  const wrap = max(nl.add(0.7).div(1.7).sub(max(nl, 0)), 0).mul(0.6);
  const back = max(positionViewDirection.dot(lightDirection.negate()), 0);
  const through = mix(float(0.6), float(1), facing).mul(max(nl.negate().add(0.4), 0).mul(0.6).add(back.mul(back).mul(back).mul(0.8)));
  reflectedLight.directDiffuse.addAssign(leafLight.mul(diffuseColor.rgb.mul(wrap.add(through))).mul(float(1 / Math.PI)).mul(leaf));
  return mix(vec3(capped), leafLight.mul(mix(float(0.6), float(1), facing)), leaf).toVar();
}
