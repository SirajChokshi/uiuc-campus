import * as THREE from 'three/webgpu';
import { T, If, float, vec3, mix, max, smoothstep, saturate, dot, type N } from '../../tsl.ts';

export const HOME = {
  dayFrom: 0.08, dayTo: 0.25,
  pick: 5,
  ceiling: 0.4,
  shade: 0.56, lit: 1.5,
  wrap: 0.6, sharp: 1.5,
  top: 0.5,
  rim: 2.5,
  rise: 0.4, riseLeast: 0.3, riseMost: 0.75,
  even: 1.25,
  split: 1.2, splitMost: 0.08,
  front: 55, back: 50,
  swing: 0.5,
  pace: 110,
  keep: 0.8,
};

const u4 = (x = 0, y = 0, z = 0, w = 0): N => T.uniform(new THREE.Vector4(x, y, z, w)).setGroup(T.renderGroup);
export const homeA = u4(0.5, 1.2, 0.5, 1.5), homeB = u4();

export function setHome(w: number) {
  homeA.value.set(HOME.shade, HOME.lit, HOME.wrap, HOME.sharp);
  homeB.value.set(HOME.top, HOME.rim, 0, w);
}

export function homeFill(shape: N, key: N, irr: N, n: N, L: N, up: N, open: N, sky: N, tint: N) {
  If(homeB.w.greaterThan(0), () => {
    const t = saturate(dot(n, L).add(homeA.z).div(homeA.z.add(1)));
    const near = T.pow(max(t, 1e-3), homeA.w).mul(homeA.y).mul(mix(float(1), open.mul(sky.mul(0.6).add(0.4)), 0.4)).toVar();
    const rest = homeA.x.mul(mix(float(1), sky, 0.45)).mul(dot(n, up).mul(homeB.x).add(1));
    const own = max(vec3(2).sub(tint), 0.5).mul(rest).add(tint.mul(near));
    shape.assign(mix(shape, own, homeB.w));
    key.assign(mix(key, irr.mul(tint).mul(near.add(0.15)), homeB.w));
  });
}

export function homeRim(rim: N, irr: N, n: N, V: N, L: N, up: N, open: N, sky: N, tint: N): N {
  const out = vec3(rim).toVar();
  If(homeB.w.greaterThan(0), () => {
    const edge = smoothstep(0.15, 0.9, saturate(dot(n, V)).oneMinus());
    const side = smoothstep(-0.6, 0.4, dot(n, L)), behind = saturate(dot(L, V).mul(-0.9).add(0.3));
    const reach = smoothstep(-0.6, 0.2, dot(n, up)).mul(open).mul(mix(float(0.4), float(1), sky));
    out.assign(mix(out, irr.mul(tint).mul(edge.mul(edge).mul(side).mul(behind).mul(reach).mul(homeB.y)), homeB.w));
  });
  return out;
}
