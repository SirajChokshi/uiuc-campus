
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { SURF } from '../../roles.ts';
import { keyLight, microTex, worn } from '../../shading.ts';
import { carried, carryAt, carryGaze } from '../pose/carry.ts';
import { INV_PI, ggx, lum, paleness, pow5, safeNorm, sat, skinDiffuse, skinFill, spread, sq } from '../shade/light.ts';
import { daylight } from './dermis.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, mix, max, min, clamp, dot, normalize, smoothstep, int } = T;

export const HAND = {
  relief: 1.2, pores: 0.05,
  f0: 0.03, nailF0: 0.045, f90: 0.6, nailF90: 0.9,
  gloss: 1.6, nailGloss: 0.9, ambient: 0.6, nailAmbient: 0.7,
  scatter: 1.15,
  cavity: 0.6,
  form: 0.3,
  lift: 0.014,
};

const OPEN = T.property('float', 'chrOpen'), THIN = T.property('float', 'chrThin'), SOFT = T.property('vec3', 'chrSoft');
const NAIL = T.property('float', 'chrNail'), THRU = T.property('float', 'chrThru'), PITS = T.property('float', 'chrPits');

const upView = (): N => T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
const fillView = (): N => safeNorm(upView().mul(0.75).add(T.cameraViewMatrix.mul(vec4(keyLight, 0)).xyz.mul(0.5)));

function specular(s: N, nh: N, nl: N, vh: N): N {
  const F = mix(s.f0, float(0.8), pow5(sat(vh).oneMinus()));
  const broad = max(s.a, 0.12), tight = max(s.a.mul(0.6), 0.06);
  const skin = ggx(nh, nl, s.nv, broad).mul(0.75).add(ggx(nh, nl, s.nv, tight).mul(0.25)).mul(F).mul(HAND.gloss).mul(s.pits);
  const held = skin.div(skin.mul(5).add(1));
  const nail = ggx(nh, nl, s.nv, max(s.a, 0.05)).mul(F).mul(HAND.nailGloss);
  return vec3(1, 0.97, 0.94).mul(mix(held, nail.div(nail.mul(2).add(1)), s.nail)).mul(mix(float(1), s.open, 0.8));
}

export class HandLighting extends THREE.PhysicalLightingModel {
  private s: N = {};
  override start(builder: N) {
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar();
    const soft = vec3(SOFT).toVar(), pale = paleness(alb).toVar(), nail = float(NAIL).toVar();
    const g = T.normalViewGeometry, p = T.positionView;
    const curve = sat(T.length(g.dFdx()).add(T.length(g.dFdy())).div(T.length(p.dFdx()).add(T.length(p.dFdy())).add(1e-5)).div(110));
    const scatter = min(worn('surfTune', 'vec4').y, 1.6).mul(THRU).mul(HAND.scatter).toVar();
    this.s = { n, V, alb, soft, pale, nail, open: float(OPEN).toVar(), pits: float(PITS).toVar(), day: float(0).toVar(),
      f0: mix(float(HAND.f0), float(HAND.nailF0), nail).toVar(),
      mid: safeNorm(mix(n, soft, 0.25)).toVar(), nv: clamp(dot(n, V), 0.03, 1).toVar(), a: sq(T.roughness).toVar(),
      glow: vec3(1, 0.3, 0.16).mul(alb.r.add(0.08)).mul(THIN.mul(scatter).mul(1.6 * INV_PI)).toVar(),
      w: vec3(0.45, 0.2, 0.15).mul(curve.mul(0.6).add(0.8).mul(scatter).mul(pale.mul(0.5).add(0.5))).add(0.03).toVar() };
    super.start(builder);
  }
  override direct(input: N) {
    if (input.lightNode?.light?.isSunLight) this.light(input, true);
    else T.If(dot(input.lightColor, vec3(1)).greaterThan(1e-4), () => this.light(input, false));
  }
  private light(input: N, key: boolean) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input, s = this.s;
    const nl = dot(s.n, L).toVar(), H = safeNorm(L.add(s.V)).toVar();
    const spec = specular(s, sat(dot(s.n, H)), sat(nl), dot(s.V, H));
    const shade = mix(vec3(1), vec3(s.open), vec3(HAND.cavity * 0.75, HAND.cavity, HAND.cavity * 1.05));
    if (!key) {
      R.directDiffuse.addAssign(C.mul(skinDiffuse(s.alb, spread(vec3(dot(s.mid, L)), s.w.mul(0.7)), s.pale).mul(shade)));
      R.directSpecular.addAssign(C.mul(spec).mul(0.8));
      return;
    }
    const sun = daylight(input).toVar();
    s.day.assign(sun);
    const l = spread(vec3(dot(s.soft, L), dot(s.mid, L), nl), s.w.mul(sun.mul(0.3).add(0.7))).toVar();
    const back = sat(dot(s.V, L.add(s.soft.mul(0.35)).negate()));
    const thru = s.glow.mul(sat(nl.negate().add(0.3)).mul(back.mul(0.75).add(0.25)));
    const d = skinDiffuse(s.alb, l, s.pale).toVar();
    const even = max(mix(vec3(lum(d)), d, 0.94), 0);
    R.directDiffuse.addAssign(C.mul(even.mul(shade).add(thru)));
    R.directSpecular.addAssign(C.mul(spec).mul(sun.mul(0.3).add(0.7)));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context, s = this.s;
    super.indirect(builder);
    const inside = builder.context.envInside ?? float(0), face = dot(s.n, fillView()).toVar();
    const sunny = smoothstep(0.3, 1.5, lum(R.directDiffuse).div(lum(irradiance).mul(lum(s.alb)).mul(INV_PI).add(1e-4))).mul(s.day).toVar();
    const fill = skinFill(irradiance, s.alb, ambientOcclusion, s.pale, dot(s.mid, upView()), inside, sunny, face);
    const form = max(face.mul(HAND.form).add(1), 0.6);
    R.indirectDiffuse.assign(max(mix(vec3(lum(fill)), fill, 0.94), 0).mul(mix(form, float(1), sunny.mul(0.6))));
    const sp = R.indirectSpecular;
    const warm = mix(sp, vec3(lum(sp)).mul(vec3(1.06, 1, 0.92)), 0.5);
    R.indirectSpecular.assign(mix(warm.mul(HAND.ambient).mul(min(s.pits, 1.2)), sp.mul(HAND.nailAmbient), s.nail));
    const rim = s.nv.oneMinus();
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(s.alb).mul(rim.mul(rim).mul(rim)).mul(s.nail.oneMinus()).mul(0.06 * INV_PI));
  }
}

export function handSpecular() {
  const c = vec3(mix(float(HAND.f0), float(HAND.nailF0), NAIL));
  T.specularColor.assign(c); T.specularColorBlended.assign(c); T.specularF90.assign(mix(float(HAND.f90), float(HAND.nailF90), NAIL));
}

const bentBy = (xy: N): N => T.normalMap(vec3(xy, max(float(1).sub(dot(xy, xy)), 0.02).sqrt()).mul(0.5).add(0.5));

export function handGraph(tex: N, dress: (t: N) => N, bumps: boolean, pores: number) {
  const a = T.attribute('aSurf', 'vec4'), tune = worn('surfTune', 'vec4'), uv = T.uv(), scale = worn('surfScale', 'vec4');
  const authored = dress(tex.sample(uv)), surf = T.varying(T.vec2(a.y, a.z), 'vSurf');
  return { base: authored, carry(_turn: unknown, bent?: N) { carryAt(bent ?? T.positionGeometry); carryGaze(vec3(0, 0, -1)); }, finish(c: N) {
    const w = worn('surfPacked', 'vec4'), pk = mix(vec3(1), worn('surfPack', 'texture').sample(uv).xyz, w.xyz);
    const [taut, shut] = carried();
    const thru = pk.z, nail = smoothstep(0.45, 0.2, thru), skin = nail.oneMinus();
    const open = surf.y.mul(pk.x).mul(shut.mul(-0.3).add(1));
    const nm = worn('surfRelief', 'texture').sample(uv).xy.mul(2).sub(1).mul(scale.zw).mul(HAND.relief).mul(taut.mul(skin).mul(-0.45).add(1));
    let slope: N = null, rvar: N = float(0), pits: N = float(1);
    if (bumps) {
      const far = smoothstep(1.5, 4, T.positionView.z.negate()).oneMinus().mul(skin);
      const m = T.texture(microTex(), uv.mul(scale.x.mul(pores))).depth(int(SURF.skin));
      slope = m.xy.sub(0.5).mul(2).mul(tune.x.mul(HAND.pores)).mul(far);
      rvar = m.w.sub(0.5).mul(-0.07).mul(far);
      pits = mix(float(1), clamp(m.z.sub(0.5).mul(1.1).add(1), 0.65, 1.3), far);
    }
    const rough = pk.y.mul(w.w).add(rvar).sub(taut.mul(skin).mul(0.06));
    return {
      colorNode: T.Fn(() => {
        THIN.assign(sat(surf.x.sub(0.15).div(0.85))); THRU.assign(thru); NAIL.assign(nail); OPEN.assign(open);
        SOFT.assign(safeNorm(mix(T.normalViewGeometry, bentBy(nm), mix(float(0.6), float(1), nail))));
        PITS.assign(pits.mul(mix(float(0.4), float(1), min(tune.z, 1))));
        const pale = mix(c.rgb, vec3(lum(c.rgb)).mul(vec3(1.25, 1.02, 0.82)), 0.45).mul(1.12);
        return vec4(mix(c.rgb, pale, taut.mul(skin).mul(0.6)), 1);
      })(),
      roughnessNode: clamp(rough, 0.12, 1),
      metalnessNode: float(0),
      aoNode: open,
      normalNode: normalize(bentBy(slope ? nm.add(slope) : nm)),
      receivedShadowPositionNode: T.positionWorld.add(T.normalWorldGeometry.mul(sat(float(1).sub(dot(T.normalWorldGeometry, keyLight).mul(1.6))).add(0.2).mul(surf.x.mul(0.012).add(HAND.lift)))).add(keyLight.mul(surf.x.mul(0.015))),
    };
  } };
}
