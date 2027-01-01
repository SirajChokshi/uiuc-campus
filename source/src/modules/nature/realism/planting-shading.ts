
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { isSet } from '../exterior/planting-pack.ts';
import { bedBody, bedFacing, lookOf } from '../exterior/planting-shading.ts';
import { parted } from '../nfence/parting.ts';
import { Batch, env, stagger, type N } from '../shading.ts';
import { body as shaped, facing as turned, paintOf, paintWeight } from '../showcase/plant-shading.ts';
import { crispAo, crispColor, crispOf, crispRelief, glossOf } from '../showcase/leaf-shading.ts';

const { attribute, uniform, varying, vec2, vec3, vec4, float, sin, cos, abs, mix, max, clamp, step, smoothstep, length, normalize, texture, positionWorld, positionView, uv, positionGeometry, cameraViewMatrix, screenCoordinate, interleavedGradientNoise, normalView, positionViewDirection, diffuseColor, specularColor, specularColorBlended, specularF90, dot, cross, dFdx, dFdy, fract, renderGroup } = TSL as N;

export const reach = uniform(new THREE.Vector4(20, 45, 100, 120)).setGroup(renderGroup) as N;
export const BAND = 0.2;
export const longer = uniform(new THREE.Vector2()).setGroup(renderGroup) as N;
const GAIN = 1.05;

class Lighting extends THREE.PhysicalLightingModel {
  m: Leaves;
  constructor(m: Leaves) { super(); this.m = m; }
  override direct(input: N, builder: N) {
    const { lightDirection, lightColor, reflectedLight, lightNode } = input;
    const sun = !!lightNode?.light?.isSunLight, { leaf, light } = this.m;
    const nl = dot(normalView, lightDirection), albedo = diffuseColor.rgb;
    const pass = sun ? light.x : float(1);
    const wrap = max(nl.add(0.8).div(1.8).sub(max(nl, 0)), 0).mul(0.6);
    const back = max(dot(positionViewDirection, lightDirection.negate()), 0);
    const peak = max(max(albedo.r, albedo.g), max(albedo.b, 0.02));
    const hue = mix(albedo, albedo.mul(albedo).div(peak), 0.5).mul(1.4);
    const through = max(nl.negate().add(0.5), 0).mul(0.22).add(back.pow(3).mul(light.y.mul(0.7).add(0.25))).mul(pass.mul(0.7).add(0.15));
    reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo.mul(wrap).add(hue.mul(through))).mul(leaf.mul(pass.mul(0.5).add(0.5)).mul(1 / Math.PI)));
    super.direct({ ...input, lightColor: sun ? lightColor.mul(mix(float(1), pass.mul(0.6).add(0.4), leaf)) : lightColor }, builder);
  }
}
export class Leaves extends THREE.MeshStandardNodeMaterial {
  leaf: N = float(1);
  light: N = vec2(1, 0.3);
  gloss: N = float(0.3);
  override setupLightingModel() { return new Lighting(this); }
  override setupSpecular() {
    const f0 = vec3(mix(float(0.014), float(0.034), this.gloss).add(env.wet.mul(0.012)));
    specularColor.assign(f0); specularColorBlended.assign(f0);
    specularF90.assign(mix(float(0.15), float(0.5), this.gloss).add(env.wet.mul(0.2)));
  }
}

export interface Maps { color: THREE.Texture; detail: THREE.Texture }
const follow = (maps: Maps, k: keyof Maps): N => { const t = texture(maps[k], uv()); t.mergeable = false; return t.onObjectUpdate(() => maps[k]); };

const rot = (v: N, c: N, s: N) => vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));

function placed() {
  const A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), L = lookOf(attribute('look', 'vec3'));
  const c = cos(A.w), s = sin(A.w), amp = abs(L.x), dist = length(A.xyz.sub(env.eye));
  const shrink = smoothstep(reach.z, reach.w, dist).oneMinus();
  const body = rot(bedBody(B, shaped(B, L)), c, s);
  const phase = B.w.mul(6.283).add(A.x.mul(0.3)).add(A.z.mul(0.23)), t = env.time;
  const gust = sin(t.mul(1.1).add(phase)).mul(0.5).add(0.6);
  const fl = sin(t.mul(6).add(phase).add(dot(positionGeometry, vec3(5.1, 4.3, 4.7)))).mul(amp).mul(length(env.wind).add(0.2)).mul(0.18);
  const off = env.wind.mul(gust.mul(amp));
  return { A, B, L, c, s, dist, pos: A.xyz.add(body.add(vec3(off.x.add(fl), fl.mul(0.6), off.y.sub(fl))).mul(shrink)) };
}

export function shadowMaterial(maps: Maps) {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
  m.shadowSide = THREE.DoubleSide;
  m.positionNode = placed().pos;
  m.colorNode = vec4(0, 0, 0, follow(maps, 'color').a);
  m.alphaTest = 0.5;
  return m;
}

export function leafMaterial(maps: Maps, lod: number) {
  const { A, B, L, c, s, dist, pos } = placed();
  const C = attribute('iC', 'vec4'), T = attribute('tint', 'vec4');
  const m = new Leaves({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
  m.shadowSide = THREE.DoubleSide;
  m.positionNode = lod < 2 ? pos.add(parted(pos, A.xyz)) : pos;

  const tex = follow(maps, 'color'), det = follow(maps, 'detail');
  const nV = varying(normalize(rot(bedFacing(B, turned(B, L)).div(vec3(step(0, B.x).mul(2).sub(1), 1, 1).mul(max(abs(B.xyz), vec3(0.001)))), c, s)));
  const n0 = normalize(nV);

  const facing = dot(nV, env.sun), toEye = normalize(env.eye.sub(A.xyz));
  const pass = smoothstep(-0.7, 0.6, facing).mul(0.9).add(0.1).mul(mix(float(0.65), float(1), L.y));
  const rim = abs(dot(nV, toEye)).oneMinus().mul(L.y);
  const vary = fract(B.w.mul(7.31)), warm = fract(B.w.mul(13.7)).sub(0.5).mul(0.12);
  const own = vec3(warm.add(1), 1, float(1).sub(warm)).mul(vary.mul(0.16).add(GAIN));
  const leaf = step(0, L.x);
  const v = { gain: varying(T.xyz.mul(own)), paint: varying(paintOf(C, T, leaf)), look: varying(vec4(pass, rim, L.y, leaf)), gloss: varying(glossOf(L.z)), crisp: varying(crispOf(L.z)) };

  const base = crispColor(tex.rgb, v.crisp).mul(v.gain);
  const lum = dot(base, vec3(0.3, 0.59, 0.11));
  const painted = mix(base, v.paint.xyz.mul(lum), paintWeight(v.paint.w, det.b));
  const wet = painted.mul(mix(float(1), float(0.75), env.wet));
  m.colorNode = vec4(wet, tex.a);
  m.alphaTest = 0.5;

  const nv = cameraViewMatrix.mul(vec4(n0, 0)).xyz;
  const d = det.xy.mul(2).sub(1).mul(smoothstep(8, 30, positionView.z.negate()).oneMinus());
  const q1 = dFdx(positionView), q2 = dFdy(positionView), st = uv(), t1 = dFdx(st), t2 = dFdy(st);
  const face = normalize(cross(q1, q2).add(vec3(0, 0, 1e-12)));
  const a = cross(q2, face), b = cross(face, q1);
  const tg = a.mul(t1.x).add(b.mul(t2.x)), bt = a.mul(t1.y).add(b.mul(t2.y));
  const k = max(max(dot(tg, tg), dot(bt, bt)), 1e-30).inverseSqrt();
  const relief = crispRelief(v.crisp);
  m.normalNode = normalize(nv.add(tg.mul(k).mul(d.x).mul(relief)).sub(bt.mul(k).mul(d.y).mul(relief)));

  m.roughnessNode = mix(mix(float(0.85), float(0.5), v.gloss), float(0.4), env.wet);
  m.aoNode = crispAo(v.look.z, v.crisp);
  m.gloss = v.gloss;
  m.leaf = v.look.w;
  m.light = v.look.xy;
  (m as N).receivedShadowPositionNode = positionWorld.add(env.sun.mul(varying(leaf.mul(length(B.xz).mul(0.35).add(0.2)))));

  const dd = varying(dist.mul(B.w.mul(stagger(1) - 1).add(1))), noise = interleavedGradientNoise(screenCoordinate.xy);
  const over = (e: N, more: N) => clamp(dd.sub(e.mul(1 - BAND)).add(more).div(max(e.mul(BAND).add(more), 1e-3)), 0, 1);
  const fin = lod === 0 ? null : noise.lessThan(lod === 1 ? over(reach.x, longer.x) : over(reach.y, longer.y));
  const fout = lod === 2 ? null : noise.greaterThanEqual(lod === 0 ? over(reach.x, longer.x) : over(reach.y, longer.y));
  m.maskNode = fin && fout ? fin.and(fout) : fin ?? fout;
  return m;
}

export function batchOf(name: string, geo: THREE.BufferGeometry, mat: THREE.Material, shadow = false) {
  const b = new Batch(geo, mat, 16, shadow ? 'only' : false);
  b.mesh.name = `nature:planting:${name}`;

  if (!isSet(name.split(':')[0])) b.mesh.userData.placements.sway = true;
  return b;
}
