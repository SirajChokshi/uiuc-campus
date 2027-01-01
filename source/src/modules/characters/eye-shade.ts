import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { IRIS } from './eyes.ts';
import { LAYERS } from './spec-surface.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, clamp, dot, cross, normalize, pow, smoothstep, length } = T;
const sat = (x: N): N => clamp(x, 0, 1);

export const EYE_RIGHT = T.property('vec3', 'chrEyeR') as N, EYE_UP = T.property('vec3', 'chrEyeU') as N;
export const EYE_AT = T.property('vec4', 'chrEyeAt') as N;

export function gaze() {
  const ahead = T.varyingProperty('vec3', 'vGaze');
  return { ahead, up: T.transformNormalToView(vec3(0, 1, 0)), carry(turn: (d: N) => N) { ahead.assign(T.transformNormalToView(turn(vec3(0, 0, -1)))); } };
}

export function eyeFrame(g: { ahead: N; up: N }, at: N) {
  const f = normalize(g.ahead.add(vec3(0, 0, 1e-4))), r = normalize(cross(f, g.up).add(vec3(1e-3, 0, 1e-3))), u = cross(r, f);
  const lean = r.mul(at.x).add(u.mul(at.y)), d = length(at);
  const ball = normalize(lean.add(f.mul(max(float(1).sub(dot(at, at)), 0.02).sqrt())));
  const iris = smoothstep(IRIS * 0.9, IRIS * 1.12, d).oneMinus();
  const coat = normalize(mix(ball, normalize(lean.mul(1.6).add(f)), smoothstep(IRIS * 0.8, IRIS * 1.35, d).oneMinus()));
  return { f, r, u, lean, d, ball, iris, coat };
}
type Frame = ReturnType<typeof eyeFrame>;

export function sunk(e: Frame, ux: N, uy: N, depth = 0.16) {
  const V = T.positionViewDirection, rad = 0.014;
  const slant = vec2(dot(V, e.r), dot(V, e.u)).div(max(dot(V, e.f), 0.45));
  const sink = sat(float(1).sub(pow(e.d.div(IRIS * 1.05), 2))).mul(depth);
  const o = e.r.mul(slant.x).add(e.u.mul(slant.y)).mul(sink.mul(-rad * 0.8));
  const p = T.positionView.mul(100 / rad), px = p.dFdx(), py = p.dFdy(), om = o.mul(100 / rad);
  const n = cross(px, py), nn = n.div(max(length(n), 1e-6));
  const a = cross(py, nn), b = cross(nn, px), det = max(dot(px, a), 1e-4);
  const shift = ux.mul(dot(a, om)).add(uy.mul(dot(b, om))).div(det);
  return shift.mul(min(float(1), float(0.03).div(max(length(shift), 1e-6))));
}

const glint = (n: N, L: N, V: N) => {
  const nh = sat(dot(n, normalize(L.add(V.mul(2.2)))));
  return pow(nh, 1600).mul(0.9).add(pow(nh, 120).mul(0.012)).mul(sat(dot(n, L).add(0.2).mul(3)));
};

export function eyeAmbient(irr: N, R: N, w: N) {
  const n = T.normalView, V = T.positionViewDirection, r = T.reflect(V.negate(), n), up = dot(r, EYE_UP);
  const fres = pow(sat(dot(n, V)).oneMinus(), 4).mul(0.5).add(0.03);
  const sky = smoothstep(-0.12, 0.12, up).mul(smoothstep(0.55, 0.95, up).mul(0.7).oneMinus());
  R.indirectSpecular.addAssign(vec3(irr).mul(fres.mul(mix(float(0.12), float(0.7), sky))).mul(w).mul(EYE_AT.w).mul(1 / Math.PI));
}

export function eyeDirect(L: N, C: N, R: N, w: N, open: N) {
  const n = T.normalView, V = T.positionViewDirection, alb = T.diffuseContribution, at = EYE_AT.xy, iris = EYE_AT.z;
  const f = cross(EYE_UP, EYE_RIGHT), lean = EYE_RIGHT.mul(at.x).add(EYE_UP.mul(at.y));
  const wrap = sat(dot(normalize(lean.add(f.mul(max(float(1).sub(dot(at, at)), 0.05).sqrt()))), L).add(0.4).div(1.4));
  const gather = sat(dot(normalize(f.sub(lean.mul(1.3))), L).add(0.15)).mul(0.95).add(0.1);
  const shade = open.mul(0.75).add(0.25).mul(open);
  R.directDiffuse.addAssign(C.mul(alb).mul(mix(wrap, gather, iris)).mul(shade).mul(w).mul(1 / Math.PI));
  R.directSpecular.addAssign(C.mul(glint(n, L, V)).mul(mix(float(0.7), float(1), iris)).mul(open.mul(0.4).add(0.6)).mul(w).mul(EYE_AT.w));
}

export function blendOver(mat: THREE.Material, src: THREE.BlendingSrcFactor) {
  Object.assign(mat, { transparent: true, depthWrite: false, alphaTest: 0, forceSinglePass: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
    blendSrc: src, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
}

class LayerLighting extends THREE.PhysicalLightingModel {
  override direct({ lightDirection: L, lightColor: C, reflectedLight: R }: N) {
    R.directSpecular.addAssign(C.mul(glint(T.normalView, L, T.positionViewDirection)).mul(EYE_AT.w));
  }
  override indirect(builder: N) { super.indirect(builder); eyeAmbient(builder.context.irradiance, builder.context.reflectedLight, float(1)); }
}
class LayerMaterial extends THREE.MeshStandardNodeMaterial {
  override copy(source: this) { super.copy(source); for (const k of ['surfMap', 'surfTint', 'surfLook']) (this as N)[k] = (source as N)[k]; return this; }
  override setupLightingModel() { return new LayerLighting(); }
  override setupSpecular() { const f0 = vec3(0.025); T.specularColor.assign(f0); T.specularColorBlended.assign(f0); T.specularF90.assign(float(0.6)); }
  override setupOutput(builder: THREE.NodeBuilder, out: N): N {
    const fog = (builder as N).fogNode;
    if (!fog) return out;
    return T.Fn(() => {
      const o = vec4(out).toVar(), through = (v: number) => { T.output.assign(vec4(v, v, v, 1)); return vec4(T.isolate(fog)).g.toVar(); };
      return vec4(o.rgb.mul(sat(through(1).sub(through(0)))), o.a);
    })();
  }
}

export const layerMaterial = (): THREE.MeshStandardNodeMaterial => new LayerMaterial();

export function layerGraph(texel: N, painted: N) {
  const v = T.varying(T.attribute('aSurf', 'vec4'), 'vLayer'), g = gaze();
  return { carry: g.carry, finish() {
    const e = eyeFrame(g, v.xy), is = (k: number) => T.step(T.abs(v.z.sub(k)), 0.5);
    const shade = is(LAYERS.shade), film = is(LAYERS.wet), cornea = is(LAYERS.cornea);
    const cover = mix(mix(float(0.1), float(0.6), smoothstep(0.15, 0.45, v.y)), clamp(texel.a, 0, 0.8), painted).mul(shade);
    const wet = cornea.add(film.mul(0.5)).mul(mix(float(1), texel.a, painted)).mul(v.w.mul(0.4).add(0.6));
    return {
      colorNode: T.Fn(() => { EYE_AT.assign(vec4(v.xy, 0, wet)); EYE_UP.assign(e.u); return vec4(0, 0, 0, cover); })(),
      roughnessNode: mix(float(0.06), float(0.15), film), metalnessNode: float(0), aoNode: wet,
      normalNode: normalize(mix(T.normalViewGeometry, e.coat, cornea)),
    };
  } };
}
