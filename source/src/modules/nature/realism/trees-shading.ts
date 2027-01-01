import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { beginCrown, crownSky, crownSun, hasCrownAir, type CrownMass } from './trees-light.ts';
import { impostorMaterial, treeKit as kit, type Dress, type N } from '../shading.ts';
import { BARK_SPAN } from './trees-grow.ts';
import { sprayTone } from './seasonal-shade.ts';
import { inView, raise } from './trees-clear.ts';
import { lampLight } from './trees-lamps.ts';
import { dissolveKeeps } from '../popin/nature-dissolve.ts';
import { relieve, type ReliefMap } from './sctrees-relief.ts';
import { sprayTurn } from '../exterior/treeleaf-turn.ts';

const { property, If, faceDirection, attribute, uniform, varying, vec2, vec3, vec4, float, sin, cos, abs, mix, max, clamp, floor, fract, step, smoothstep, length, normalize, texture, positionGeometry, normalGeometry, uv, normalView, positionViewDirection, diffuseColor, positionWorld, cross, dFdx, dFdy, specularColor, specularColorBlended, specularF90 } = TSL as N;
const { env, rotY, toView, reshape, outdoors, weather, chord, throughCrown } = kit;

export interface CanopyMaps { color: THREE.Texture; detail: THREE.Texture; bark: THREE.Texture; barkNormal: THREE.Texture }
export interface CanopyLook { gloss: number; span: THREE.Vector2; vary: number; map?: THREE.Texture; cutout?: boolean; flip?: boolean; relief?: ReliefMap }
const ownOf = (f: N) => f.object.userData.dress as { map: THREE.Texture; range: THREE.Vector4; look: CanopyLook; form: THREE.Vector4 };

class CanopyLight extends THREE.PhysicalLightingModel {
  m: CanopyMaterial;
  crownLight = true;
  constructor(m: CanopyMaterial) { super(); this.m = m; }
  override start(builder: N) {
    beginCrown(builder, this.m);
    super.start(builder);
  }
  ownCrown(builder: N) { beginCrown(builder, this.m); return hasCrownAir(builder); }
  override indirect(builder: N) {
    if (!hasCrownAir(builder)) return super.indirect(builder);
    crownSky(builder);
  }
  override direct(input: N, builder: N) {
    const { lightDirection, lightColor, reflectedLight, lightNode } = input;
    if (lightNode?.light?.isSunLight && hasCrownAir(builder)) return crownSun(builder, lightDirection, lightColor);
    const { glow, thin, leaf } = this.m, sun = !!lightNode?.light?.isSunLight;
    const nl = normalView.dot(lightDirection), albedo = diffuseColor.rgb;
    if (!sun) return super.direct({ ...input, lightColor: lampLight(input, nl, leaf, this.m.open) }, builder);
    const pass = glow.x;
    const wrap = max(nl.add(0.6).div(1.6).sub(max(nl, 0)), 0).mul(0.55);
    const back = max(positionViewDirection.dot(lightDirection.negate()), 0);
    const peak = max(max(albedo.r, albedo.g), max(albedo.b, 0.02));
    const hue = mix(albedo, albedo.mul(albedo).div(peak), 0.6).mul(vec3(1.7, 1.6, 1.15));
    const through = pass.mul(0.85).add(0.12)
      .mul(max(nl.negate().add(0.35), 0).mul(0.45).add(back.pow(3).mul(glow.y.mul(1.3).add(0.45)).add(back.pow(12).mul(0.8))))
      .mul(thin);
    reflectedLight.directDiffuse.addAssign(lightColor.mul(albedo.mul(wrap).add(hue.mul(through))).mul(float(leaf).mul(1 / Math.PI)));
    super.direct({ ...input, lightColor: lightColor.mul(mix(float(1), pass.mul(0.5).add(0.5), leaf)) }, builder);
  }
}
class CanopyMaterial extends THREE.MeshStandardNodeMaterial {
  glow: N; thin: N; open: N = float(1); leaf: N = float(1); gloss: N = float(0.02); mass: CrownMass | null = null; fetchSamples: (() => void) | null = null;
  override setupDiffuseColor(builder: N) { this.fetchSamples?.(); super.setupDiffuseColor(builder); }
  override setupLightingModel() { return new CanopyLight(this); }
  override setupSpecular() {
    const f0 = this.gloss.add(env.wet.mul(0.02));
    specularColor.assign(vec3(f0)); specularColorBlended.assign(vec3(f0));
    specularF90.assign(mix(float(0.3), float(0.6), env.wet));
  }
}

const sample = (t: THREE.Texture, shared: boolean): N => {
  const n = texture(t, uv());
  n.mergeable = false;
  return shared ? n : n.onObjectUpdate((f: N) => ownOf(f).map);
};

export class CanopyShading {
  private nodes?: Record<keyof CanopyMaps, N>;
  private made = new Map<string, THREE.Material>();
  private color: THREE.Texture;
  constructor(maps: CanopyMaps | THREE.Texture) {
    if (maps instanceof THREE.Texture) { this.color = maps; return; }
    this.color = maps.color;
    this.nodes = { color: sample(maps.color, true), detail: sample(maps.detail, true), bark: sample(maps.bark, true), barkNormal: sample(maps.barkNormal, true) };
  }

  swap(maps: CanopyMaps) { for (const k of Object.keys(maps) as (keyof CanopyMaps)[]) this.nodes![k].value = maps[k]; }

  private body() {
    const A = attribute('iA', 'vec4'), B = attribute('iB', 'vec4'), C = attribute('iC', 'vec4'), T = attribute('tint', 'vec4');
    const form: N = uniform(new THREE.Vector4(0, 10, 0, 1)).onObjectUpdate((f: N) => ownOf(f).form);
    const c = cos(A.w), s = sin(A.w), dist = length(A.xyz.sub(env.eye));
    const P = positionGeometry, amp = abs(T.w).min(2), t = env.time, w = env.wind, speed = length(w).max(0.05);
    const travel = A.x.mul(w.x).add(A.z.mul(w.y)).div(speed);
    const gust = sin(t.mul(0.7).sub(travel.mul(0.035))).mul(0.35).add(sin(t.mul(1.9).add(B.w.mul(6.283))).mul(0.2)).add(0.6);
    const beat = B.w.mul(9).add(P.x.mul(0.45)).add(P.y.mul(0.35)).add(P.z.mul(0.5));
    const bob = vec3(sin(t.mul(1.7).add(beat)), sin(t.mul(2.3).add(beat.mul(1.3))).mul(0.8), cos(t.mul(1.5).add(beat.mul(0.8)))).mul(amp.mul(speed).mul(0.16));
    const lean = w.mul(gust.mul(amp));
    const isWood = step(0, T.w).oneMinus();
    const body: N = rotY(P.mul(B.xyz), c, s);
    const h = clamp(P.y.div(form.y), 0, 1.2), k = h.mul(h).mul(form.z), ang = B.w.mul(6.283), u = P.mul(10).div(form.y);
    const reach = form.y.mul(B.x).mul(fract(B.w.mul(7.3)).mul(0.045)).mul(k);
    const swell = sin(u.x.mul(0.5).add(u.y.mul(0.6)).add(B.w.mul(40))).mul(sin(u.z.mul(0.45).sub(u.y.mul(0.4)).add(B.w.mul(23)))).mul(0.24).mul(k).add(1);
    const shaped: N = vec3(body.x.mul(swell).add(cos(ang).mul(reach)), kit.lifted(body.y, C.w, raise(body.y, form.xy, B.y)), body.z.mul(swell).add(sin(ang).mul(reach)));
    return { A, B, C, T, c, s, dist, P, t, speed, isWood, form, moved: vec3(lean.x, 0, lean.y).add(bob) as N, body, shaped };
  }

  dress(look: CanopyLook, range: N, shadow = false): Dress {
    const own = { map: look.map ?? this.color, relief: look.relief?.map, range: range.value as THREE.Vector4, look, form: new THREE.Vector4(look.span.x, Math.max(1, look.span.y), look.vary, look.relief?.gain ?? 1) };
    return { material: shadow ? this.caster(look) : this.material(look), own };
  }

  private caster({ cutout = true }: CanopyLook) {
    const key = `shadow|${cutout}`, hit = this.made.get(key);
    if (hit) return hit;
    const g = this.body(), m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide });
    m.shadowSide = THREE.DoubleSide;
    m.positionNode = g.A.xyz.add(reshape(g.shaped.add(g.moved), g.body.y));
    if (cutout) {
    m.colorNode = vec4(0, 0, 0, this.nodes ? max(this.nodes.color.sample(uv()).a, varying(g.isWood)) : sample(this.color, false).a);
      m.alphaTest = 0.5;
    }
    m.maskNode = outdoors();
    this.made.set(key, m);
    return m;
  }

  private material({ gloss: g0, cutout = true, flip = false, relief }: CanopyLook) {
    const key = `${cutout}|${flip}|${relief ? +relief.rough : ''}`, hit = this.made.get(key);
    if (hit) return hit;
    const atlas = this.nodes;
    const { A, B, C, T, P, c, s, dist, t, speed, isWood, form, moved, body, shaped } = this.body();
    const range: N = uniform(new THREE.Vector4()).onObjectUpdate((f: N) => ownOf(f).range);
    const gloss: N = uniform(g0).onObjectUpdate((f: N) => ownOf(f).look.gloss);
    const F = attribute('card', 'vec4'), K = attribute('crown', 'vec4'), leafy = isWood.oneMinus();
    const size = floor(F.w.div(262144)), code = F.w.sub(size.mul(262144)), hi = floor(code.div(512));
    const extent = size.mul(0.5).mul(B.y), fx = hi.div(511).mul(2).sub(1), fz = code.sub(hi.mul(512)).div(511).mul(2).sub(1);
    const toEye = normalize(env.eye.sub(A.xyz.add(body)));
    const n0 = normalize(rotY(vec3(fx, max(float(1).sub(fx.mul(fx)).sub(fz.mul(fz)), 0.001).sqrt(), fz), c, s));
    const facing = n0.dot(toEye), fn = n0.mul(step(0, facing).mul(2).sub(1));
    const k = atlas ? sprayTurn(abs(facing), dist) : smoothstep(0.02, 0.25, abs(facing)).mul(mix(float(0.2), float(0.65), smoothstep(8, 80, dist)));
    const o = rotY(F.xyz.mul(B.xyz).mul(leafy), c, s), aim = normalize(mix(fn, toEye, k)), axis = fn.cross(aim), dd = fn.dot(aim);
    const turned = o.mul(dd.sub(1)).add(axis.cross(o)).add(axis.mul(axis.dot(o).div(dd.add(1))));
    const mid = P.sub(F.xyz), ph = mid.x.mul(5.3).add(mid.y.mul(4.1)).add(mid.z.mul(3.7));
    const fl = sin(t.mul(6.5).add(ph)).add(sin(t.mul(10.3).add(ph.mul(2.1))).mul(0.5)).mul(F.xyz.length().mul(0.8).min(1.5)).mul(speed.min(1.8)).mul(0.035).mul(smoothstep(60, 120, dist).oneMinus()).mul(leafy);
    const local = shaped.add(turned).add(moved).add(n0.mul(fl));

    const scale = max(B.xyz, vec3(0.001));
    const o3 = rotY(K.xyz, c, s), path = chord(o3);
    const up = leafy.mul(path.mul(extent).mul(smoothstep(-0.1, 0.5, toEye.dot(env.sun.negate())).mul(0.9).add(0.3)).add(extent.mul(0.1).add(0.35)));
    const lit = throughCrown(o3, path, toEye, atlas ? 0.8 : 0.95), nG = normalize(rotY(normalGeometry.div(scale), c, s));
    const light = varying(vec4(lit, K.w, up)), open = light.z;
    const nP = varying(vec4(nG, isWood)), nV = nP.xyz;
    const wood = nP.w, cover = wood.oneMinus();
    const nW = normalize(flip ? nV.mul(faceDirection) : mix(nV, nV.mul(faceDirection), wood));

    const m = new CanopyMaterial({ roughness: 0.7, metalness: 0, side: THREE.DoubleSide });
    let sampled: N, n = nW, isLeaf = cover, pick: N = float(0.5), barkRough: N = float(0.92), barkOpen: N = open;
    if (atlas) {
      const tP = varying(vec4(mix(vec3(nV.z.add(0.2), 0, nV.x.negate()).normalize(), rotY(F.xyz.mul(scale), c, s), isWood), T.y)), tangent = tP.xyz;
      const st = uv(), tex = property('vec4', 'canopyTex'), det = property('vec4', 'canopyDet');
      m.fetchSamples = () => {
        const gx = dFdx(st).toVar(), gy = dFdy(st).toVar();
        If(wood.greaterThan(0.5), () => {
          const grid = vec2(0.25, 0.5), at = floor(st.mul(1 / BARK_SPAN)).sub(vec2(1, 0)).add(fract(st)).mul(grid).toVar();
          tex.assign(vec4(atlas.bark.sample(at).grad(gx.mul(grid), gy.mul(grid)).rgb, 1));
          det.assign(atlas.barkNormal.sample(at).grad(gx.mul(grid), gy.mul(grid)));
        }).Else(() => {
          tex.assign(atlas.color.sample(st).grad(gx, gy));
          det.assign(atlas.detail.sample(st).grad(gx, gy));
        });
      };
      sampled = tex;
      const dn = det.xy.mul(2).sub(1).mul(mix(float(0.8), float(1.3), wood));
      const tg = normalize(tangent.sub(nW.mul(nW.dot(tangent))).add(vec3(0, 1e-3, 0)));
      n = normalize(nW.add(tg.mul(dn.x)).add(cross(nW, tg).mul(dn.y)));
      isLeaf = smoothstep(0.1, 0.25, det.z).mul(cover); pick = clamp(det.z.sub(0.3).div(0.7), 0, 1);
      barkRough = det.z.max(0.75);
      barkOpen = clamp(tP.w.mul(1.15), 0.4, 1);
    }
    const bent = !atlas && relief ? relieve(relief.map, nW, mix(float(0.85), float(1.15), wood), flip ? faceDirection : undefined) : null;
    if (!atlas) sampled = sample(this.color, false);
    if (bent) n = bent.normal;

    m.positionNode = kit.unfolded(reshape(local, body.y), A.xyz, dist, range, B.w);
    const tone = varying(vec4(T.xyz.mul(mix(vec3(1), atlas ? C.xyz : C.xyz.mul(sprayTone(K, mid, B.w)), leafy)), kit.staggered(dist, B.w))), albedo = sampled.rgb.mul(tone.xyz);
    m.colorNode = vec4(weather(bent ? albedo.mul(mix(bent.centred(form.w), float(1), wood)) : albedo, nW), cutout ? sampled.a : float(1));
    m.normalNode = toView(n);
    m.leaf = cover;
    m.mass = { at: o3, normal: nG, glow: lit, open: K.w };
    m.glow = light.xy;
    m.open = open;
    m.thin = isLeaf.mul(atlas ? fract(pick.mul(5.1)).mul(0.7).add(0.65) : 0.9).mul(open.mul(0.6).add(0.5));
    m.gloss = mix(float(0.012), gloss.mul(open.mul(0.8).add(0.2)), isLeaf);
    const dry = mix(mix(float(0.9), atlas ? fract(pick.mul(3.7)).mul(0.2).add(0.52) : float(0.65), cover), barkRough, wood);
    m.roughnessNode = mix(bent && relief!.rough ? bent.rough(dry) : dry, float(0.45), env.wet);
    m.aoNode = mix(mix(float(atlas ? 0.6 : 0.45), float(1), open), atlas ? barkOpen : mix(float(0.45), float(1), barkOpen).mul(bent ? bent.open : float(1)), wood);
    (m as N).receivedShadowPositionNode = positionWorld.add(env.sun.mul(light.w));
    if (cutout) m.alphaTest = 0.5;
    m.maskNode = kit.fadeAt(tone.w, range).and(dissolveKeeps()).and(outdoors()).and(inView(env.eye, cover));
    this.made.set(key, m);
    return m;
  }
}

export function canopyImpostor(...args: Parameters<typeof impostorMaterial>): THREE.Material {
  const src = impostorMaterial(...args) as N;
  const f = new CanopyMaterial({ roughness: 0.9, metalness: 0, side: THREE.DoubleSide }) as N;
  for (const k of ['positionNode', 'colorNode', 'normalNode', 'alphaTest', 'maskNode', 'glow']) f[k] = src[k];
  f.leaf = src.leaf;
  f.thin = src.leaf.mul(0.85);
  f.gloss = float(0.015);
  f.aoNode = mix(float(1), float(0.85), src.leaf);
  return f;
}
