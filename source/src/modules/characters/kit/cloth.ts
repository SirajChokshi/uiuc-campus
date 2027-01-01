import * as TSL from 'three/tsl';
import { worn } from '../shading.ts';

type N = any;
const T: N = TSL;
const { float, vec3, mix, max, step, abs, dot, normalize } = T;

export const DYED = { weave: 1.8, folds: 2, crease: 1.8, cavity: 1.2 };

const kind = (): N => T.varyingProperty('vec4', 'vKind2').x;
const fabric = (): N => { const k = kind(); return step(k, 6.5).mul(step(0.5, abs(k.sub(5)))); };
const shut = (): N => {
  const w = worn('surfPacked', 'vec4').x, ao = mix(float(1), worn('surfPack', 'texture').sample(T.uv()).x, w);
  return float(1).sub(T.varyingProperty('vec4', 'vSurf').w.mul(ao)).mul(fabric());
};

export const creased = (c: N): N => c.mul(max(float(1).sub(shut().mul(DYED.cavity)), 0.5));

const done = new WeakMap<object, { ao: N; normal: N }>();

export function deepen(mat: N) {
  if (!mat.surfTune || !mat.surfScale || !mat.aoNode || !mat.normalNode) return;
  mat.surfTune.x *= DYED.weave;
  const was = mat.aoNode, bent = mat.normalNode;
  let d = done.get(was);
  if (!d) {
    const on = fabric(), ao = max(float(1).sub(float(1).sub(was).mul(mix(float(1), float(DYED.crease), on))), 0);
    const nm = worn('surfRelief', 'texture').sample(T.uv()).xy.mul(2).sub(1).mul(worn('surfScale', 'vec4').zw).mul((DYED.folds - 1)).mul(on);
    const tilt = T.normalMap(vec3(nm, max(float(1).sub(dot(nm, nm)), 0.02).sqrt()).mul(0.5).add(0.5)).sub(T.normalViewGeometry);
    done.set(was, (d = { ao, normal: normalize(vec3(bent).add(tilt)) }));
  }
  mat.aoNode = d.ao; mat.normalNode = d.normal;
}
