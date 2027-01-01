import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { keyLight } from '../../../shading.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, mix, max, min, clamp, dot, pow, smoothstep, step, normalize } = T;
const INV_PI = 1 / Math.PI;
const sat = (x: N): N => clamp(x, 0, 1), sq = (x: N): N => x.mul(x), lum = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
const safe = (v: N): N => normalize(v.add(vec3(1e-5, 3e-5, 2e-5)));

export const RESPONSE = [[1, 0.03, 0.8, 0.12], [0.8, 0.04, 0.9, 0.02], [1.3, 0.02, 1, 0.05], [0.15, 0.6, 0.4, 0], [0.45, 0.4, 0.3, 0.1], [0.8, 0.04, 0.8, 0.05], [0.8, 0.06, 0.6, 0.3]];

export const FIBRE = T.property('vec4', 'clFibre'), OPEN = T.property('float', 'clOpen'), YARN = T.property('float', 'clYarn');
export const COVERED = T.property('float', 'clCovered');
export const EASE = T.property('vec2', 'clEase');
export const MATTE = T.property('float', 'clMatte');
const fibreOf = (alb: N): N => mix(alb, max(alb, 0.002).sqrt(), 0.6).add(0.02);

class ClothLighting extends THREE.PhysicalLightingModel {
  private s: N = {};
  override start(builder: N) {
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar(), nv = clamp(dot(n, V), 0.03, 1).toVar();
    const a = max(sq(T.roughness), 0.2);
    this.s = {
      n, V, alb, nv, sigma: FIBRE.z.mul(0.6).toVar(), a2: sq(a).toVar(),
      cavity: mix(vec3(1), mix(alb, vec3(1), 0.6), sat(float(1).sub(OPEN).mul(0.9))).toVar(),
      sheen: fibreOf(alb).mul(FIBRE.x).mul(clamp(YARN.mul(2).add(1), 0.3, 1.8)).toVar(),
      rim: pow(nv.oneMinus(), 2.5).mul(0.2).toVar(), thru: alb.mul(alb.sqrt()).mul(FIBRE.w).mul(INV_PI).toVar(),
      gloss: mix(vec3(1), max(alb, 0.004).sqrt(), 0.3).mul(FIBRE.y).toVar(),
      ease: T.vec2(EASE).toVar(),
      matte: float(MATTE).toVar(), fuzz: mix(alb, max(alb, 0.002).sqrt(), 0.35).mul(0.1).toVar(),
    };
    super.start(builder);
  }
  override direct(input: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input, { n, V, alb, nv, sigma, a2, cavity, sheen, rim, thru, gloss, ease, matte, fuzz } = this.s;
    const key = !!input.lightNode?.light?.isSunLight;
    const go = () => {
      const nl0 = dot(n, L).toVar(), nl = sat(nl0).toVar(), H = safe(L.add(V)).toVar(), nh = sat(dot(n, H)).toVar();
      const lv = dot(L, V).sub(nl0.mul(nv)).toVar(), m = mix(float(1), max(nl, nv), step(0, lv));
      const wrapped = nl.add(max(sat(nl0.add(0.4).div(1.4)).sub(nl), 0).mul(ease.x).mul(0.6));
      const diffuse = max(wrapped.mul(float(1).sub(sigma.mul(0.35)).add(sigma.mul(0.4).mul(lv).div(m.add(0.05)))), 0).mul(1.12 * INV_PI);
      const l1 = sat(nl0.add(0.2).div(1.2)).toVar(), D = sq(max(float(1).sub(sq(nh)), 1e-4)).mul(0.9);
      const vis = float(1).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4));
      let sum: N = alb.mul(diffuse).add(sheen.mul(min(D.mul(vis).mul(l1), 1.2).mul(0.45).add(rim.mul(l1))));
      if (key) sum = sum.add(thru.mul(sq(sat(dot(V, L.negate()).mul(0.6).add(sat(nl0.negate()).mul(0.6))))));
      const even = sat(nl0.add(0.12).div(1.12)).toVar();
      const rough = max(even.mul(lv.mul(0.22).div(mix(float(1), max(even, nv), step(0, lv)).add(0.05)).add(0.82)), 0).toVar();
      const dry = alb.mul(rough.div(rough.mul(0.25).add(0.9)).mul(1.05 * INV_PI)).add(fuzz.mul(sq(sq(nv.oneMinus())).mul(sat(nl0.add(0.3))).mul(INV_PI)));
      R.directDiffuse.addAssign(C.mul(mix(sum.mul(cavity), dry.mul(mix(vec3(1), cavity, 0.78)), matte)));
      if (key) {
        const d = sq(nh).mul(a2.sub(1)).add(1), g = a2.mul(nl).mul(0.5 * INV_PI).div(sq(d).mul(mix(nl.mul(2), nl.add(nv), a2).add(0.02)));
        const f = sat(dot(V, H)).oneMinus();
        R.directSpecular.addAssign(C.mul(gloss).mul(g).mul(mix(float(0.04), float(0.3), sq(sq(f)).mul(f))).mul(cavity).mul(matte.oneMinus()));
      }
    };
    if (key) go(); else T.If(dot(C, vec3(1)).greaterThan(1e-4), go);
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion: ao, reflectedLight: R } = builder.context, { n, alb, nv, ease, matte, fuzz } = this.s;
    super.indirect(builder);
    const toward = safe(T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz.mul(0.75).add(T.cameraViewMatrix.mul(vec4(keyLight, 0)).xyz.mul(0.5)));
    const k = smoothstep(0.3, 1.5, lum(R.directDiffuse).div(lum(irradiance).mul(lum(alb)).mul(INV_PI).add(1e-4))).oneMinus().toVar(), face = dot(n, toward).toVar();
    const shaped = mix(clamp(face.add(1.1), 0.45, 1.7), clamp(face.mul(0.5).add(1.2), 0.85, 1.55), ease.x);
    const usual = mix(float(1), shaped, k).mul(mix(float(1), ao.mul(0.5).add(0.5), k.mul(ease.x.mul(-0.5).add(1)))).mul(1.08).mul(ease.y.add(1));
    const rim = pow(nv.oneMinus(), 2.5).mul(sat(face.mul(0.7).add(0.5))).mul(0.55 * INV_PI);
    const form = mix(usual, mix(float(1), clamp(face.mul(0.85).add(1.1), 0.6, 1.5), k).mul(1.1), matte);
    const edge = mix(fibreOf(alb).mul(rim.mul(ao).mul(FIBRE.x)), fuzz.mul(sq(sq(nv.oneMinus())).mul(INV_PI).mul(ao)), matte);
    R.indirectDiffuse.assign(R.indirectDiffuse.mul(form).add(irradiance.mul(edge)).mul(COVERED));
    R.indirectSpecular.mulAssign(FIBRE.y.mul(0.6).mul(matte.oneMinus()));
  }
}

export class ClothMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel() { return new ClothLighting(); }
}
