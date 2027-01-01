import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { cut } from '../../cutover/api.ts';
import { FINISH, FINISH_STEP } from './finish.ts';
import { streetAlong } from './mirror.ts';
import { chromeSeen, coatOn, farParts, glinted, lifted, partsOf, type Parts, type Seen } from './r-carchrome.ts';




type N = any;
const T: N = TSL;
const { float, vec3, mix, max, smoothstep, saturate, luminance, dot, reflect } = T;

const knob = (v: number): N => T.uniform(v).setGroup(T.renderGroup);

export const tune: Record<string, N> = {
  fill: knob(0.6),
  shape: knob(0.6),
  sill: knob(0.55),
  coat: knob(2.6),
  sky: knob(3.2),
  street: knob(0.35),
  ground: knob(0.8),
  trace: knob(0.8),
  hue: knob(0.25),
  base: knob(0.6),
  metal: knob(0.12),
  glass: knob(0.3),
  rim: knob(0.75),
  glint: knob(0.8),
  cabin: knob(0.7),
  top: knob(1.3),
};

export interface Around {
  read(p: N, d: N): N;
  open: N;
  weight: N;
}

export const paint2: { night: N; around: Around | null; low: boolean; ab: boolean; on: N; probe: Record<string, N> } = { night: float(0), around: null, low: false, ab: false, on: knob(1), probe: {} };

const surf: N = T.attribute('surf', 'vec4');
const finish = () => {
  const k = T.floor(surf.w.add(0.5).div(FINISH_STEP)).toVar(), is = (f: number) => T.step(T.abs(k.sub(f)), 0.5);
  return { paint: is(FINISH.paint).toVar(), trim: is(FINISH.trim).toVar(), wheel: is(FINISH.wheel).toVar(), cabin: is(FINISH.cabin).toVar() };
};

const muted = (c: N, keep: N) => mix(vec3(luminance(c)), c, keep);
export const toward = (n: N) => T.cameraWorldMatrix.transformDirection(reflect(T.positionViewDirection.negate(), n)).toVar();

let lastSeen: Seen = {};

export function mirror(p: N, r: N, rough: N, up: N, was: N, seen?: Seen) {
  const A = paint2.around!, K = tune;
  const flat = T.normalize(vec3(r.x, 0, r.z.add(1e-4)));
  const side = A.read(p, flat).toVar();
  const level = max(luminance(up.rgb), 1e-4).toVar();
  const soft = rough.mul(0.5).add(0.03);
  const line = mix(float(0.7), float(0.06), saturate(up.a));
  let wall: N = smoothstep(line.add(soft), line.sub(soft), r.y), grain: N = float(1), tint: N = vec3(1);
  if (!paint2.low) {
    const s = streetAlong(r, rough).toVar(), l = max(luminance(s.rgb), 1e-4);
    wall = s.a.mul(smoothstep(0.9, 0.7, r.y));
    grain = mix(float(1), l.div(l.add(level.mul(0.5))).mul(2.2).add(0.15), K.trace);
    const c = muted(s.rgb.div(l), K.hue).toVar();
    tint = vec3(T.min(c.r, c.b.mul(1.05)), T.min(c.g, max(c.r, c.b).mul(1.05)), c.b);
  }
  Object.assign(seen ?? (lastSeen = {}), { side, level, wall, grain, r, up, was });
  const walls = muted(side.rgb, K.hue.mul(0.6)).mul(K.street).mul(grain).mul(mix(vec3(1), tint, 0.5));
  const sky = muted(mix(up.rgb, A.open.mul(level.div(max(luminance(A.open), 1e-4))), 0.5), 0.7).mul(K.sky).mul(mix(float(1.15), float(0.8), saturate(r.y)));
  const floor = muted(up.rgb, K.hue).mul(K.ground.mul(0.22));
  const out = mix(floor, mix(sky, walls, wall), smoothstep(-0.1, 0.03, r.y)).toVar();
  const l = max(luminance(out), 1e-5), most = level.mul(K.top).mul(K.sky);
  return mix(vec3(was), out.mul(float(1).div(l.div(most).mul(0.4).add(1))), A.weight);
}

export const eased = (n: N) => mix(tune.rim, float(1), smoothstep(0.05, 0.5, saturate(dot(n, T.positionViewDirection))));

const P: N = THREE.PhysicalLightingModel.prototype;

function polish(c: N, env: N, P: Parts, S: Seen) {
  c.radiance.assign(mix(env, chromeSeen(S, T.roughness, paint2.around!.weight, paint2.low ? undefined : P), P.metal));
}

export function polishFar(c: N, skinned: boolean | N, paint: N, layer: N, lamp: N, pane: N, dull: N, fill: N, spec: N): N {
  const R = c.reflectedLight, K = tune, S = lastSeen;
  const M = farParts(paint2.night, paint, layer, lamp, pane, typeof skinned === 'boolean' ? float(+skinned) : skinned);
  const back = mix(float(1), float(1).div(max(dull, 0.01)), M.metal).toVar();
  R.directDiffuse.mulAssign(back);
  R.directSpecular.assign(glinted(R.directSpecular, R.directSpecular.div(max(spec.mul(K.glint).mul(dull), 1e-3)).mul(spec), M, S));
  R.indirectDiffuse.mulAssign(lifted(fill, M).div(max(fill, 1e-3)).mul(back));
  const seen = chromeSeen(S, T.roughness, paint2.around!.weight).mul(T.diffuseColor.rgb).mul(T.metalness).mul(c.ambientOcclusion);
  R.indirectSpecular.assign(mix(R.indirectSpecular, seen.mul(M.gain), M.metal));
  return coatOn(M);
}

function shape(c: N, coat: N, M: Parts, S: Seen) {
  const R = c.reflectedLight, K = tune, F = finish();
  const bare = smoothstep(0.35, 0.75, T.metalness).mul(F.paint.oneMinus()).toVar();
  const dulled = mix(float(1), mix(K.metal, K.metal.mul(2), F.wheel), bare).toVar();
  const dull = mix(dulled, float(1), M.metal).toVar();
  const plate = F.trim.mul(smoothstep(0.12, 0.3, luminance(T.diffuseColor.rgb))).mul(smoothstep(0.35, 0.1, T.metalness)).toVar();
  const inside = mix(float(1), K.cabin, F.cabin).toVar();
  const spec = c.ambientOcclusion.mul(0.5).add(0.5).toVar();
  const form = mix(mix(K.shape.oneMinus(), float(1), smoothstep(-0.3, 0.9, T.normalWorld.y)), float(1), plate);
  R.directDiffuse.mulAssign(spec.mul(dull).mul(inside));
  R.directSpecular.assign(glinted(R.directSpecular.mul(spec.mul(K.glint).mul(dulled).mul(inside)), R.directSpecular.mul(spec), M, S));
  const sill = mix(mix(K.sill, float(1), smoothstep(0.2, 0.9, T.positionGeometry.y)), float(1), plate).toVar();
  R.indirectDiffuse.mulAssign(lifted(mix(K.fill, float(1), plate).mul(form).mul(sill), M).mul(dull).mul(inside));
  R.indirectSpecular.mulAssign(mix(mix(float(1), K.base, coat).mul(sill).mul(dulled).mul(inside).mul(eased(T.normalView)), M.gain, M.metal));
}

export function calmCoat(m: N, b: N, left: N | null, cracks: N | null) {
  const A = paint2.around!, c = b.context, R = c.reflectedLight, K = tune;
  const p = vec3(T.positionWorld).toVar(), up = A.read(p, vec3(0, 1, 0)).toVar();
  if (m.glass) {
    c.radiance.assign(mirror(p, toward(T.normalView), T.roughness, up, c.radiance));
    P.indirect.call(m, b);
    const k = float(1).div(max(T.diffuseColor.a, 0.04)).mul(left ?? 1).toVar();
    R.indirectSpecular.mulAssign(k.mul(K.glass).mul(eased(T.normalView)));
    R.directSpecular.mulAssign(k.mul(K.glint));
    R.indirectDiffuse.mulAssign(0.1); R.directDiffuse.mulAssign(0.1);
    if (cracks) {
      R.indirectDiffuse.addAssign(vec3(0.9, 0.97, 1).mul(luminance(c.irradiance).mul(0.32).add(luminance(c.radiance).mul(0.6))).mul(cracks));
    }
    return;
  }
  const coat = m.clearcoat ? saturate(T.clearcoat).toVar() : float(0);
  const S: Seen = {}, M = partsOf(paint2.night);
  const env = (m.clearcoat ? mirror(p, toward(T.clearcoatNormalView), mix(T.roughness, T.clearcoatRoughness, coat), up, m.clearcoatRadiance, S) : mirror(p, toward(T.normalView), T.roughness, up, c.radiance, S)).toVar();
  polish(c, env, M, S);
  if (m.clearcoat) m.clearcoatRadiance.assign(env);
  P.indirect.call(m, b);
  shape(c, coat, M, S);
  if (m.clearcoat) {
    m.clearcoatSpecularIndirect.mulAssign(K.coat.mul(coatOn(M)).mul(eased(T.clearcoatNormalView)).mul(mix(float(0.7), float(1), smoothstep(0.2, 0.8, T.positionGeometry.y))));
    m.clearcoatSpecularDirect.mulAssign(K.glint);
  }
}

export function calmSheen(m: N, b: N) {
  const A = paint2.around!, c = b.context, K = tune;
  const coat = (m.coat = saturate(m.layer).toVar()), smooth = (m.smooth = T.getRoughness({ roughness: float(0.05) }).toVar());
  const p = vec3(T.positionWorld).toVar(), up = A.read(p, vec3(0, 1, 0)).toVar();
  const S: Seen = {}, M = partsOf(paint2.night, true);
  const env = mirror(p, toward(T.normalView), mix(T.roughness, smooth, coat), up, c.radiance, S).toVar();
  polish(c, env, M, S);
  P.indirect.call(m, b);
  shape(c, coat, M, S);
  const nv = saturate(dot(T.normalView, T.positionViewDirection)).toVar(), dfg = T.DFGLUT({ roughness: smooth, dotNV: nv }).toVar();
  m.shine = env.mul(dfg.x.mul(0.04).add(dfg.y).mul(K.coat).mul(coatOn(M)).mul(eased(T.normalView)).mul(c.ambientOcclusion).mul(coat)).toVar();
  const f = nv.mul(-5.55473).sub(6.98316).mul(nv).exp2().mul(0.96).add(0.04);
  m.keep = coat.mul(f).oneMinus().toVar();
}

export const cabinGlow = (glow: N, cabin: N): N => !cut.ctx ? glow : T.Fn(() => {
  if (!paint2.around) return vec3(glow);
  const k = mix(float(1), tune.cabin.mul(0.5), cabin.mul(paint2.night.oneMinus()));
  return vec3(glow).mul(paint2.ab ? mix(float(1), k, paint2.on) : k);
})();

export function either(m: N, b: N, plain: () => void, calm: () => void) {
  if (!paint2.around || !b.context.envKey) return plain();
  if (!paint2.ab) return calm();
  const c = b.context, R = c.reflectedLight, Q = paint2.probe;
  const own = [R.directDiffuse, R.directSpecular, R.indirectDiffuse, R.indirectSpecular, ...(m.clearcoat ? [m.clearcoatSpecularDirect, m.clearcoatSpecularIndirect] : [])];
  const all = [...own, c.radiance, c.irradiance, ...(m.clearcoat ? [m.clearcoatRadiance] : [])], was = all.map((v) => vec3(v).toVar());
  plain();
  ['dd', 'ds', 'id', 'is', 'cd', 'ci'].slice(0, own.length - 1).forEach((k, i) => own[i].mulAssign(Q[k]));
  if (m.shine) m.shine.mulAssign(Q.ci);
  const extra = m.shine ? ['shine', 'keep'] : [], kept = extra.map((k) => m[k]);
  const old = own.map((v) => vec3(v).toVar());
  all.forEach((v, i) => v.assign(was[i]));
  calm();
  own.forEach((v, i) => v.assign(mix(old[i], v, paint2.on)));
  extra.forEach((k, i) => { m[k] = mix(kept[i], m[k], paint2.on); });
}
