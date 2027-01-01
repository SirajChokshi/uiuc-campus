import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { carriedAt, carryAt } from '../pose/carry.ts';
import { CURL } from '../../cards.ts';
import { EYE_AT, EYE_LID, EYE_RIGHT, EYE_UP, blendOver, eyeDirect, eyeFill, eyeFrame, gaze, layerGraph, layerMaterial, sunk } from './eye.ts';
import { lidsOf, seatedColour, wetMargin } from './socket.ts';
import { EYE_OPEN, filmRoughness, footprint, meniscus, placeEye } from './optics.ts';
import { plainIris, sampled } from '../../eyes.ts';
import { deriveViews as deriveBodyViews } from './derived.ts';
import type { FaceForm } from './face-form.ts';
import { CALM_SIZE } from '../../micro.ts';
import { keyLight, microTex, worn, type Shaded } from '../../shading.ts';
import { control, hasControl } from '../../spec.ts';
import { INV_PI, fleshy, lum, paleness, safeNorm, sat, skinDiffuse, skinFill, spread, sq } from './light.ts';
import { LOCK, cardAlpha, cardColour, cardSurface, lockFill, lockLight, maneSurface } from './locks.ts';
import { strandsOf } from './hair-strands.ts';
import { SKIN_F0, SKIN_F90, ambientGain, bodySpecular, crowdSpecular, oilZone, skinAmbient, skinBreakup, skinRoughness, skinSheen } from './skin.ts';
import { livingSkin, toneVector } from './complexion.ts';
import { FIBRES, LAYERS, SURF, packedMap } from '../../spec-surface.ts';
import { CLOTH, clothBump, clothCarry, clothDirect, clothFill, clothFolds, clothRoughness, clothSet, clothSurface, crowdCloth, crowdClothDirect, crowdClothFill } from './cloth.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, abs, step, clamp, dot, normalize, cross, pow, select, smoothstep, int } = T;
const prop = (type: string, name: string): N => T.property(type, name);

const SKIN = prop('float', 'chrSkin'), EYE = prop('float', 'chrEye'), FUZZ = prop('float', 'chrFuzz'), THIN = prop('float', 'chrThin');
const OPEN = prop('float', 'chrOpen'), FLOW = prop('vec3', 'chrFlow'), STRAND = prop('float', 'chrStrand'), SHIFT = prop('float', 'chrShift');
const WEFT = prop('float', 'chrWeft'), LIE = prop('vec2', 'chrLie'), FIBRE = prop('vec3', 'chrFibre');
const MANE = prop('float', 'chrMane'), SCATTER = prop('float', 'chrScatter');
const SOFT = prop('vec3', 'chrSoft'), PITS = prop('float', 'chrPits');

const onlyEyes = (f: () => void) => T.If(EYE.greaterThan(0.01), f);
const sunlit = (R: N, irr: N, alb: N): N => smoothstep(0.3, 1.5, lum(R.directDiffuse).div(lum(irr).mul(lum(alb)).mul(INV_PI).add(1e-4)));
const upView = (): N => T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;
const fillView = (): N => safeNorm(upView().mul(0.75).add(T.cameraViewMatrix.mul(vec4(keyLight, 0)).xyz.mul(0.5)));

class BodyLighting extends THREE.PhysicalLightingModel {
  private s: Record<string, N> = {};
  override start(builder: N) {
    const n = vec3(T.normalView).toVar(), V = vec3(T.positionViewDirection).toVar(), alb = max(T.diffuseContribution, 0).toVar();
    const soft = vec3(SOFT).toVar(), skin = float(SKIN).toVar(), pale = paleness(alb).toVar(), flesh = fleshy(alb).toVar();
    const g = T.normalViewGeometry, p = T.positionView;
    const curve = sat(T.length(g.dFdx()).add(T.length(g.dFdy())).div(T.length(p.dFdx()).add(T.length(p.dFdy())).add(1e-5)).div(90)).toVar();
    const scatter = skin.mul(min(SCATTER, 1.6)).mul(flesh.mul(0.75).add(0.25)).toVar();
    this.s = { n, V, alb, soft, skin, pale, flesh, scatter, mid: safeNorm(mix(n, soft, 0.2)).toVar(), nv: clamp(dot(n, V), 0.03, 1).toVar(),
      a: sq(T.roughness).toVar(), w: vec3(0.45, 0.15, 0.1).mul(curve.mul(0.8).add(0.7).mul(scatter).mul(pale.mul(0.6).add(0.4))).add(0.015).toVar() };
    super.start(builder);
  }
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input, s = this.s;
    const { n, V, alb, skin } = s;
    const nl = dot(n, L).toVar();
    const cavity = mix(1, OPEN, 0.45);
    super.direct({ ...input, lightColor: C.mul(sat(FUZZ).mul(-0.06).add(1)).mul(cavity).mul(EYE.oneMinus()).mul(skin.oneMinus()).mul(sat(MANE).mul(-0.35).add(1)).mul(LOCK.x.mul(0.2).mul(sat(MANE)).add(1)).mul(CLOTH.x.oneMinus()) }, builder);
    T.If(CLOTH.x.greaterThan(0.01), () => clothDirect(L, C, R, n, V, alb, OPEN, WEFT, s.a));
    T.If(skin.greaterThan(0.01), () => {
      const lit = spread(vec3(dot(s.soft, L), dot(s.mid, L), nl), s.w).toVar();
      const shade = mix(1, OPEN, 0.7);
      const back = sat(dot(V, L.add(s.soft.mul(0.35)).negate()));
      const glow = THIN.mul(sat(nl.negate().add(0.35))).mul(back.mul(0.75).add(0.25)).mul(s.scatter);
      const thru = vec3(1, 0.32, 0.17).mul(alb.r.add(0.08)).mul(glow.mul(1.4 * INV_PI));
      R.directDiffuse.addAssign(C.mul(skinDiffuse(alb, lit, s.pale).mul(shade).add(thru)).mul(skin));
      const H = safeNorm(L.add(V));
      R.directSpecular.addAssign(C.mul(bodySpecular(sat(dot(n, H)), sat(nl), s.nv, dot(V, H), s.a, s.pale, s.flesh, OPEN, PITS)).mul(skin));
    });
    onlyEyes(() => eyeDirect(L, C, R, EYE));
    T.If(MANE.greaterThan(0.01), () => {
      const h = lockLight(FLOW, n, V, L, SHIFT, alb, float(0.7), OPEN);
      const rim = pow(sat(dot(n, V)).oneMinus(), 2.5).mul(sat(dot(V, L.negate()).mul(0.7).add(0.4)));
      R.directDiffuse.addAssign(C.mul(h.diffuse.mul(0.35).add(alb.sqrt().mul(0.6).add(0.03).mul(rim.mul(INV_PI)).mul(LOCK.x.mul(0.5).add(1)))).mul(MANE).mul(cavity));
      R.directSpecular.addAssign(C.mul(h.spec.mul(mix(vec3(1), max(alb, 0.004).sqrt(), 0.5))).mul(MANE.mul(0.6)).mul(cavity));
    });

    const fuzz = FUZZ.mul(CLOTH.x.oneMinus());
    const h = normalize(L.add(V)), nh = sat(dot(n, h)), nv = max(dot(n, V), 0.08), l1 = sat(nl.add(0.15).div(1.15));
    const sheen = pow(max(float(1).sub(nh.mul(nh)), 1e-4), 2.2).mul(0.9).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4)).mul(l1);
    const fibre = FIBRE.mul(0.55).add(0.03);
    R.directDiffuse.addAssign(C.mul(fibre).mul(min(sheen, 1.2)).mul(fuzz).mul(0.32).mul(cavity));
    const spill = max(sat(nl.add(0.35).div(1.35)).sub(sat(nl)), 0), through = sat(dot(V, L.negate()).mul(0.6).add(sat(nl.negate()).mul(0.6)));
    R.directDiffuse.addAssign(C.mul(alb).mul(spill.mul(sat(fuzz)).add(through.mul(through).mul(WEFT.mul(CLOTH.x.oneMinus())).mul(alb.sqrt()))).mul(cavity).mul(INV_PI));
    R.directDiffuse.addAssign(C.mul(alb).mul(sat(float(1).sub(nv)).mul(sat(nl)).mul(fuzz).mul(0.35 * INV_PI)));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context, s = this.s;
    super.indirect(builder);
    const nv = sat(dot(T.normalView, T.positionViewDirection)), rim = pow(nv.oneMinus(), 3), alb = T.diffuseContribution;
    T.If(s.skin.greaterThan(0.01), () => {
      const inside = builder.context.envInside ?? float(0), up = dot(s.mid, upView());
      const fill = skinFill(irradiance, s.alb, ambientOcclusion, s.pale, up, inside, sunlit(R, irradiance, s.alb), dot(s.mid, fillView()));
      R.indirectDiffuse.assign(mix(R.indirectDiffuse, fill, s.skin));
      const sp = R.indirectSpecular;
      R.indirectSpecular.assign(mix(sp, skinAmbient(sp, s.pale, PITS), s.skin));
    });
    T.If(MANE.greaterThan(0.01), () => {
      lockFill(R, irradiance, ambientOcclusion, FLOW, s.n, s.V, fillView(), SHIFT, alb, MANE.mul(0.45), sat(MANE), 1);
    });
    onlyEyes(() => eyeFill(irradiance, builder.context.radiance, R, EYE, keyLight));
    T.If(CLOTH.x.greaterThan(0.01), () => clothFill(R, irradiance, ambientOcclusion, s.n, s.V, s.alb, fillView(), sunlit(R, irradiance, s.alb)));
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(FIBRE).mul(rim).mul(FUZZ).mul(CLOTH.x.oneMinus()).mul(0.33 * INV_PI));
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(alb).mul(rim).mul(SKIN).mul(0.08 * INV_PI));
  }
}

class HairLighting extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    super.direct({ ...input, lightColor: C.mul(STRAND.oneMinus()) }, builder);
    const n = T.normalView, V = T.positionViewDirection, alb = max(T.diffuseContribution, 0.004);
    const h = lockLight(FLOW, n, V, L, SHIFT, alb, LIE.x, OPEN);
    const lit = C.mul(STRAND);
    R.directDiffuse.addAssign(lit.mul(h.diffuse));
    const coil = pow(sat(dot(n, safeNorm(L.add(V)))), 5).mul(clamp(SHIFT.add(0.4), 0.1, 0.8)).mul(0.02).mul(LIE.x.oneMinus());
    R.directSpecular.addAssign(lit.mul(h.spec.mul(LIE.y).add(coil.mul(OPEN))));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context;
    super.indirect(builder);
    const alb = max(T.diffuseContribution, 0.004), irr = irradiance.mul(ambientOcclusion);
    R.indirectDiffuse.addAssign(irr.mul(alb).mul(STRAND.mul(0.12 * INV_PI)));
    lockFill(R, irradiance, ambientOcclusion, FLOW, T.normalView, T.positionViewDirection, fillView(), SHIFT, alb,
      LIE.y.mul(OPEN).mul(LIE.x.mul(0.5).add(0.5)), STRAND);
  }
}


class KeptMaterial extends THREE.MeshStandardNodeMaterial {
  override copy(source: this) {
    super.copy(source);
    for (const k in source) if (/^(surf|tint)/.test(k)) (this as N)[k] = (source as N)[k];
    return this;
  }
}
class WornMaterial extends KeptMaterial {
  override setup(b: N) { deriveBodyViews(b); return super.setup(b); }
  override setupLightingModel() { return new BodyLighting(); }
  override setupSpecular() {
    const fuzz = sat(FUZZ);
    const f0 = vec3(mix(mix(mix(mix(float(0.04), float(0.024), fuzz), float(0.02), MANE), float(SKIN_F0), SKIN), EYE_AT.w.mul(0.012), EYE));
    T.specularColor.assign(f0);
    T.specularColorBlended.assign(mix(f0, T.diffuseColor.rgb, T.metalness));
    T.specularF90.assign(mix(mix(mix(mix(float(1), float(0.4), fuzz), float(0.22), MANE), float(SKIN_F90), SKIN), EYE_AT.w.mul(0.3), EYE));
  }
}
class HairMaterial extends KeptMaterial {
  override setup(b: N) { deriveBodyViews(b); return super.setup(b); }
  override setupLightingModel() { return new HairLighting(); }
  override setupSpecular() {
    const f0 = vec3(0.02);
    T.specularColor.assign(f0); T.specularColorBlended.assign(f0); T.specularF90.assign(float(0.25));
  }
}

const table = (rows: number[][]) => T.uniformArray(rows[0].map((_, i) => new THREE.Vector4(rows[0][i], rows[1][i], rows[2][i], rows[3][i])), 'vec4').setGroup(T.renderGroup);
const KINDS = table([[...CALM_SIZE, 0.05, 0.05].map((m) => 1 / m),
  FIBRES, [0.13, 0.24, 0.26, 0.2, 0.08, 0.08, 0.12, 0.13, 0, 0], [0.05, 0.12, 0.11, 0.06, 0.03, 0.03, 0.05, 0.025, 0, 0]]);

const THROUGH = T.uniformArray([0.12, 0.02, 0.05, 0, 0.1, 0, 0.3, 0, 0, 0], 'float').setGroup(T.renderGroup);

type Nodes = Partial<Record<'colorNode' | 'normalNode' | 'roughnessNode' | 'metalnessNode' | 'aoNode' | 'maskShadowNode' | 'receivedShadowPositionNode', N>>;
interface Graph { base: N; carry(turn: (d: N) => N, bent?: N): void; finish(c: N): Nodes }
const graphs = new Map<string, Graph>(), finished = new WeakMap<object, Nodes>();

function liftShadow(amount: N): N {
  const n = T.normalWorldGeometry, away = sat(float(1).sub(dot(n, keyLight).mul(1.6)));
  return T.positionWorld.add(n.mul(float(amount).mul(away.add(0.2))));
}


const blank = (r: number, g: number, b: number) => sampled(new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1));
let blanks: { map: THREE.Texture; pack: THREE.Texture; relief: THREE.Texture; strands: THREE.Texture } | null = null;

function fillPack(mat: N, src: THREE.MeshStandardMaterial, usable: boolean, ao = 1) {
  const t = usable ? packedMap(src) : null, has = (m: THREE.Texture | null) => (t && m && (m === t || m.source === t.source) ? 1 : 0);
  mat.surfPack = t ?? blanks!.pack;
  mat.surfPacked = new THREE.Vector4(has(src.aoMap) * (src.aoMapIntensity ?? 1) * ao, has(src.roughnessMap), has(src.metalnessMap), src.roughness ?? 1);
}
function readPack() {
  const w = worn('surfPacked', 'vec4'), t = mix(vec3(1), worn('surfPack', 'texture').sample(T.uv()).xyz, w.xyz);
  return { ao: t.x, rough: t.y.mul(w.w), metal: t.z };
}

type Kind = 'body' | 'hair' | 'fringe' | 'edge' | 'layer';

export function shadeSpec(geo: THREE.BufferGeometry, src: THREE.MeshStandardMaterial, edge: boolean, bumps: boolean): Shaded | null {
  const d = geo.userData;
  if (!d.surf) return null;
  d.specRich = bumps;
  const map = d.noMaps ? null : src.map ?? null, own = !!(src.vertexColors && geo.attributes.color);
  let kind: Kind;
  if (d.surf === 'layer') kind = 'layer';
  else if (d.surf === 'hair') { if (!map) return null; kind = edge ? 'edge' : d.fringe ? 'fringe' : 'hair'; }
  else if (src.transparent || (!map && !d.surfKnown)) return null;
  else kind = 'body';
  blanks ??= { map: blank(255, 255, 255), pack: blank(255, 255, 255), relief: blank(128, 128, 255), strands: blank(128, 128, 255) };

  const coloured = own && kind !== 'layer', key = `${kind}${+coloured}${kind === 'body' ? +bumps : ''}`;
  let graph = graphs.get(key);
  if (!graph) {
    const tex = worn('surfMap', 'texture'), tint = worn('surfTint', 'vec4');
    const dress = (t: N): N => { const x = t.mul(tint); return coloured ? vec4(x.rgb.mul(T.attribute('color', 'vec3')), x.a) : x; };
    if (kind === 'body') graph = bodyGraph(tex, dress, bumps);
    else if (kind === 'layer') { const base = dress(tex.sample(T.uv())); graph = { base, ...layerGraph(base, worn('surfLook', 'vec4').x) }; }
    else { const texel = tex.sample(T.uv()); graph = { base: dress(texel), ...hairGraph(tex, texel, kind) }; }
    graphs.set(key, graph);
  }

  const mat: N = kind === 'body' ? new WornMaterial() : kind === 'layer' ? layerMaterial() : new HairMaterial();
  const c = src.color ?? new THREE.Color(1, 1, 1), v4 = (x: number, y: number, z: number, w: number) => new THREE.Vector4(x, y, z, w);
  mat.surfMap = map ?? blanks.map;
  mat.surfTint = v4(c.r, c.g, c.b, kind === 'body' ? 1 : src.opacity ?? 1);
  if (kind === 'layer') {
    mat.surfLook = v4(map || (src.opacity < 1 && geo.attributes.aSurf.getZ(0) === LAYERS.shade) ? 1 : 0, 0, 0, 0);
  } else if (kind === 'body') {
    const authored = !!d.surfAuthored, scale = d.metresPerUv ?? 1, relief = d.noMaps ? null : src.normalMap;
    fillPack(mat, src, !d.noMaps);
    mat.surfRelief = relief ?? blanks.relief;
    const scan = !!d.scan, orc = hasControl(src.userData) && !!src.roughnessMap && !d.noMaps ? 1 : 0;
    if (orc) mat.surfPacked.z = 1;
    mat.surfTune = v4(control(src.userData, 'detail') * (scan && src.userData?.detail === undefined ? 0.6 : 1), control(src.userData, 'scatter'), control(src.userData, 'sheen'), orc);
    const face = d.face as FaceForm | undefined;
    mat.surfScale = v4(scale, face?.eye ?? 0.013, (src.normalScale?.x ?? 1) * +!!relief, (src.normalScale?.y ?? 1) * +!!relief * (d.flipNormal ? -1 : 1));
    mat.surfFace = face ? v4(face.nose.x, face.nose.y, face.nose.z, face.tone || 0.2) : v4(0, 1.6, -0.12, 0.2);
    mat.surfSkin = toneVector(d.skinTone);
    const [l, r] = face?.lids ?? [{ x: -0.032, y: 1.64, w: 0.012, h: 0.005 }, { x: 0.032, y: 1.64, w: 0.012, h: 0.005 }];
    mat.surfLidL = v4(l.x, l.y, 1 / l.w, 1 / l.h); mat.surfLidR = v4(r.x, r.y, 1 / r.w, 1 / r.h);
    mat.surfLook = v4(authored ? 0 : 1, authored ? 0 : d.surfStated ? 0.42 : 0.5, orc ? 0 : src.metalness ?? 0, d.eyeShell ? 0.5 : -1);
    const phys = src as THREE.MeshPhysicalMaterial, sheen = phys.sheen > 0 && phys.sheenColor ? phys.sheenColor.clone().multiplyScalar(phys.sheen) : null;
    const gloss = sheen ? Math.max(sheen.r, sheen.g, sheen.b) : 0;
    mat.surfSheen = gloss > 0.01 ? v4(sheen!.r / gloss, sheen!.g / gloss, sheen!.b / gloss, Math.min(1.3, 0.5 + gloss)) : v4(1, 1, 1, 0);
    if (!map && d.eyes) {
      const plain = c.r + c.g + c.b > 2.2 || (c.r === c.g && c.g === c.b && c.r > 0.4);
      mat.surfMap = plainIris(plain ? new THREE.Color(0.16, 0.09, 0.05) : c); mat.surfTint.set(1, 1, 1, 1);
    }
  } else {
    const known = d.hairLook as { mean: number; fill: number } | undefined, width = (map!.image as { width: number } | null)?.width ?? 1024;
    fillPack(mat, src, true, 0.8);
    const orc = hasControl(src.userData) && src.roughnessMap ? 1 : 0;
    if (orc) mat.surfPacked.z = 1;
    const drawn = strandsOf(geo);
    mat.surfStrands = drawn ?? blanks.strands;
    mat.surfTune = v4(Math.min(src.alphaTest || 0.4, 0.4), drawn ? 1 : 0, control(src.userData, 'sheen'), orc);
    mat.surfScale = v4(width, known ? known.mean : -1, known?.fill ?? 0.2, src.roughnessMap || known ? 1 : 0);
  }
  const g = graph;
  return { mat, key: `spec-${key}`, base: g.base, carry: g.carry, shared: kind === 'body', finish(base) {
    let done = finished.get(base);
    if (!done) finished.set(base, (done = g.finish(base)));
    Object.assign(mat, done);
    mat.vertexColors = false; mat.opacity = 1;
    mat.map = mat.normalMap = mat.roughnessMap = mat.metalnessMap = mat.aoMap = null;
    if (kind === 'layer') { blendOver(mat, THREE.OneFactor); mat.side = THREE.DoubleSide; mat.userData.weather = false; }
    else if (kind !== 'body') {
      mat.metalness = 0; mat.shadowSide = THREE.DoubleSide;
      mat.surfHair = STRAND;
      if (kind === 'fringe' || kind === 'edge') { blendOver(mat, THREE.SrcAlphaFactor); mat.alphaTest = 0.02; }
      else { mat.transparent = false; mat.depthWrite = true; mat.alphaTest = Math.min(src.alphaTest || 0.4, 0.4); }
    }
  } };
}

function hairGraph(tex: N, texel: N, kind: 'hair' | 'fringe' | 'edge'): Omit<Graph, 'base'> {
  const soft = kind !== 'hair';
  const a = T.attribute('aSurf', 'vec4');
  const v = T.varyingProperty('vec4', 'vFlow');
  const len = T.length(v.xyz), strand = step(0.4, len);
  return {
    carry(turn) { const l = T.length(a.xyz); v.assign(vec4(T.transformNormalToView(turn(a.xyz.add(vec3(0, 1e-3, 0)))).mul(select(l.greaterThan(0.5), l, float(0))), a.w)); },
    finish(c) {
      const nrm = T.normalViewGeometry, s = worn('surfScale', 'vec4'), pack = readPack(), tune = worn('surfTune', 'vec4');
      const px = T.uv().mul(s.x), lod = max(T.log2(max(max(T.length(px.dFdx()), T.length(px.dFdy())), 1)), 0);
      const open = v.w.mul(pack.ao), shine = mix(float(1), clamp(float(1.65).sub(pack.rough.mul(1.08)), 0.55, 1.45), s.w).mul(tune.z.mul(mix(float(1), pack.metal.mul(2), tune.w)));
      const hair = cardSurface(texel, tex.sample(T.uv()).bias(3), worn('surfStrands', 'texture').sample(T.uv()), tune.y, max(s.y, 0), step(0, s.y), open, shine, lod, tune.x);
      const filled = c.a.mul(mix(float(1), min(lod, 5).mul(s.z).add(1), strand));
      const alpha = cardAlpha(kind, filled, c.a, lod, tune.x, strand, hair.cover);
      return {
        colorNode: T.Fn(() => {
          const t = v.xyz.sub(nrm.mul(dot(v.xyz, nrm))).toVar();
          FLOW.assign(normalize(t.add(cross(nrm, vec3(0.31, 0.12, 0.94)).mul(1e-3))));
          STRAND.assign(strand); OPEN.assign(open);
          LIE.assign(vec2(sat(len.sub(CURL).div(1 - CURL)), hair.shine));
          SHIFT.assign(hair.shift); LOCK.assign(hair.lock);
          return vec4(cardColour(c.rgb.mul(mix(1, v.w, 0.15)), hair, strand), alpha);
        })(),
        normalNode: nrm, roughnessNode: mix(float(0.85), float(0.7), strand), metalnessNode: float(0), aoNode: mix(open, mix(float(0.4), float(1), open), strand),
        ...(soft ? {} : { maskShadowNode: texel.a.mul(worn('surfTint', 'vec4').w).greaterThan(0.55).and(strand.greaterThan(0.5)) }),
        receivedShadowPositionNode: liftShadow(strand.mul(0.035).add(0.005)),
      };
    } };
}

function bodyGraph(tex: N, dress: (t: N) => N, bumps: boolean): Graph {
  const a = T.attribute('aSurf', 'vec4'), sheen = worn('surfSheen', 'vec4'), tune = worn('surfTune', 'vec4');
  const is = (k: number) => step(abs(a.x.sub(k)), 0.5), kind = int(clamp(a.x.add(0.5), 0, 9)), row = KINDS.element(kind);
  const skinA = is(SURF.skin), eyeA = is(SURF.eye);
  const surf = T.varying(vec4(skinA, eyeA, mix(THROUGH.element(kind), a.y, skinA), a.z), 'vSurf');
  const weave = mix(a.y.oneMinus(), float(1), skinA).mul(tune.x), stated = step(0.01, sheen.w);
  const look4 = T.varying(vec4(row.x, mix(row.y, sheen.w, stated.mul(step(0.01, row.y))).mul(tune.z), row.z.mul(weave), row.w.mul(weave)), 'vKind');
  const extra = T.varying(vec4(mix(min(a.x, 7), float(SURF.hair), is(SURF.hair)), mix(a.w, float(0), eyeA), vec2(a.y, a.w).mul(eyeA)), 'vKind2');
  const clothAt = clothCarry(a, tune.x);
  const head = carriedAt;
  const g = gaze(true), at = extra.zw, e = eyeFrame(g, at), uv = T.uv(), scale = worn('surfScale', 'vec4');
  let seen: N = tex.sample(uv);
  if (bumps) {
    const ux = uv.dFdx(), uy = uv.dFdy();
    seen = tex.sample(uv.add(sunk(e, at, ux, uy, scale.y).mul(step(0.5, surf.y)))).grad(ux, uy);
  }
  const texel = seen, authored = dress(seen);
  return { base: authored, carry(turn, bent) { g.carry(turn); carryAt(bent ?? T.positionGeometry); }, finish(c) {
    const [skin, eye, thin] = [surf.x, surf.y, surf.z.mul(surf.x)], set = worn('surfLook', 'vec4'), pack = readPack(), face = worn('surfFace', 'vec4');
    const open = surf.w.mul(pack.ao), mane = sat(extra.x.sub(7.5)), fuzz = look4.y.mul(mix(float(1), pack.metal.mul(2), tune.w));
    const passes = mix(float(1), pack.metal, tune.w);
    const f = head.sub(face.xyz), onFace = smoothstep(0.05, 0.1, f.z).oneMinus().mul(smoothstep(-0.13, -0.09, f.y)).mul(smoothstep(0.12, 0.16, f.y).oneMinus()).mul(smoothstep(0.07, 0.1, abs(f.x)).oneMinus());
    const zone = oilZone(f, onFace);
    const cloth = clothSurface(extra.x, clothAt, head, mix(tune.z, sheen.w, stated).mul(mix(float(1), pack.metal.mul(2), tune.w)), pack.metal.mul(set.z), bumps);
    let grain: N = cloth.grain, slope: N = null, rvar: N = float(0), pits: N = float(1);
    if (bumps) {
      const layer = int(min(extra.x, 7).add(0.5)), far = smoothstep(2, 6, T.positionView.z.negate()).oneMinus();
      const m = T.texture(microTex(), uv.mul(look4.x.mul(scale.x))).depth(layer);
      const on = far.mul(min(tune.x, 1)).mul(eye.add(mane).oneMinus()).max(0);
      grain = m.z.sub(0.5).mul(look4.w).mul(far).mul(mane.oneMinus());
      slope = m.xy.sub(0.5).mul(2).mul(look4.z.mul(far)).mul(mane.oneMinus()).mul(skin.mul(0.5).add(1));
      const broken = skinBreakup(m, microTex(), uv.mul(scale.x), on);
      rvar = mix(m.z.sub(0.5).mul(-0.12).add(m.w.sub(0.5).mul(0.06)).mul(on), broken.shift, skin);
      pits = broken.through;
      grain = mix(grain, cloth.grain, cloth.on); slope = slope.mul(cloth.on.oneMinus()); rvar = rvar.mul(cloth.on.oneMinus());
    }
    const lidAt = mix(worn('surfLidL', 'vec4'), worn('surfLidR', 'vec4'), step(face.x, head.x));
    const lids = lidsOf(head, lidAt, face.x, scale.y, footprint(scale.y));
    const raw = worn('surfRelief', 'texture').sample(uv).xy.mul(2).sub(1), nm = raw.mul(scale.zw);
    const bent = clothFolds(nm.mul(mane.mul(-0.5).add(1)), cloth);
    const map = (xy: N): N => T.normalMap(vec3(xy, max(float(1).sub(dot(xy, xy)), 0.02).sqrt()).mul(0.5).add(0.5));
    const nrm = clothBump(map(slope ? bent.add(slope) : bent), cloth);
    const r0 = select(extra.y.greaterThan(0.01), extra.y, mix(pack.rough, max(pack.rough, set.y), skin));
    const alb0 = max(c.rgb, 0), pale = paleness(alb0), flesh = fleshy(alb0);
    const satin = skinRoughness(r0, pale, flesh, open, zone, passes);
    return {
      colorNode: T.Fn(() => {
        const lived = mix(c.rgb, livingSkin(authored.rgb, c.rgb, worn('surfSkin', 'vec4'), f, head.xy.sub(lidAt.xy), passes), skin);
        clothSet(cloth);
        SKIN.assign(skin); EYE.assign(eye); FUZZ.assign(mix(fuzz, float(0.15), mane)); MANE.assign(mane.mul(min(tune.z, 1.5)));
        THIN.assign(sat(thin.sub(0.15).div(0.85)).mul(passes));
        SCATTER.assign(tune.y.mul(mix(float(0.35), float(1), passes))); OPEN.assign(open); WEFT.assign(surf.z.mul(skin.oneMinus()));
        SOFT.assign(safeNorm(mix(T.normalViewGeometry, map(nm), 0.7))); PITS.assign(pits.mul(skinSheen(tune.z, passes)));
        const fall = safeNorm(vec3(f.x, f.y.sub(0.16), f.z.sub(0.12)));
        const down = e.r.mul(fall.x).add(e.u.mul(fall.y)).sub(e.f.mul(fall.z));
        FLOW.assign(safeNorm(down.sub(T.normalViewGeometry.mul(dot(down, T.normalViewGeometry)))));
        SHIFT.assign(clamp(lum(alb0).sqrt().sub(0.3).mul(1.5), -0.25, 0.25));
        maneSurface(tex, texel.rgb, mane, SHIFT);
        const seen = placeEye(e, at, lids.at, scale.y, lidAt.w, bumps);
        EYE_RIGHT.assign(e.r); EYE_UP.assign(e.u); EYE_AT.assign(vec4(seen.at, seen.iris, smoothstep(set.w.sub(0.05), set.w.add(0.05), e.d)));
        EYE_LID.assign(vec2(lids.lid.mul(mix(float(1), surf.w, set.x.oneMinus().mul(0.5))), lids.tear));
        const alb = lived.mul(grain.add(1)), fibre = mix(vec3(lum(alb)), alb, 0.75).sqrt();
        FIBRE.assign(mix(fibre, sheen.xyz.mul(max(lum(fibre), 0.25)), stated.mul(0.5)));
        const out = vec3(alb).toVar();
        T.If(eye.greaterThan(0.01), () => { out.assign(mix(alb, seatedColour(max(alb, 0), seen.at, seen.d, seen.iris, face.w, lids, EYE_OPEN.w), eye)); });
        return vec4(out, 1);
      })(),
      roughnessNode: clamp(mix(mix(mix(clothRoughness(r0, cloth), satin, skin).add(rvar).max(mane.mul(0.72)), float(0.3), wetMargin(head, lidAt, onFace).mul(skin).mul(0.6)), filmRoughness(e.d), eye), 0.05, 1),
      metalnessNode: pack.metal.mul(set.z).mul(skin.oneMinus()),
      aoNode: mix(open, float(1), eye.mul(0.3)),
      normalNode: normalize(mix(nrm, meniscus(e.coat, e.u, lids.tear), eye)),
      receivedShadowPositionNode: liftShadow(skin.mul(thin.mul(0.03).add(0.015)).add(0.012)).add(keyLight.mul(thin.mul(0.04))),
    };
  } };
}

class CrowdLighting extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    const n = T.normalView, V = T.positionViewDirection, alb = T.diffuseContribution, nl = dot(n, L).toVar(), cavity = mix(1, OPEN, 0.45).toVar();
    const woven = crowdCloth(FUZZ), fuzz = FUZZ.mul(woven.oneMinus());
    super.direct({ ...input, lightColor: C.mul(FUZZ.mul(-0.06).add(1)).mul(cavity).mul(SKIN.oneMinus()).mul(woven.oneMinus()) }, builder);
    crowdClothDirect(L, C, R, n, V, alb, OPEN, FUZZ);
    const pale = paleness(alb), lit = spread(vec3(nl), vec3(0.48, 0.17, 0.11).mul(pale.mul(0.45).add(0.55)).add(0.015));
    const h = normalize(L.add(V)), nh = sat(dot(n, h)), nv = max(dot(n, V), 0.08), l1 = sat(nl.add(0.15).div(1.15));
    const sheen = pow(max(float(1).sub(nh.mul(nh)), 1e-4), 2.2).mul(0.9).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4)).mul(l1);
    const spill = max(sat(nl.add(0.35).div(1.35)).sub(sat(nl)), 0).add(sat(nv.oneMinus()).mul(sat(nl)).mul(0.35));
    R.directDiffuse.addAssign(C.mul(skinDiffuse(alb, lit, pale).mul(SKIN).add(alb.mul(spill.mul(fuzz)).mul(INV_PI)).add(FIBRE.mul(0.55).add(0.03).mul(min(sheen, 1.2)).mul(fuzz).mul(0.32))).mul(cavity));
    R.directSpecular.addAssign(C.mul(crowdSpecular(nh, sat(nl), nv, dot(V, h), sq(T.roughness), pale, alb)).mul(SKIN).mul(cavity));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context;
    super.indirect(builder);
    const alb = T.diffuseContribution, pale = paleness(alb), inside = builder.context.envInside ?? float(0);
    R.indirectDiffuse.assign(mix(R.indirectDiffuse, skinFill(irradiance, alb, ambientOcclusion, pale, dot(T.normalView, upView()), inside, sunlit(R, irradiance, alb), dot(T.normalView, fillView())), SKIN));
    R.indirectSpecular.mulAssign(mix(float(1), ambientGain(pale), SKIN));
    crowdClothFill(R, irradiance, ambientOcclusion, T.normalView, T.positionViewDirection, alb, fillView(), sunlit(R, irradiance, alb), FUZZ);
    const rim = pow(sat(dot(T.normalView, T.positionViewDirection)).oneMinus(), 3);
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(FIBRE.mul(FUZZ).mul(crowdCloth(FUZZ).oneMinus()).mul(0.33).add(alb.mul(SKIN).mul(0.08))).mul(rim).mul(INV_PI));
  }
}
class CrowdMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel() { return new CrowdLighting(); }
  override setupSpecular() {
    const f0 = vec3(mix(mix(float(0.04), float(0.024), FUZZ), float(SKIN_F0), SKIN));
    T.specularColor.assign(f0); T.specularColorBlended.assign(f0); T.specularF90.assign(mix(mix(float(1), float(0.4), FUZZ), float(SKIN_F90), SKIN));
  }
}
export function crowdLook() {
  return { mat: new CrowdMaterial() as THREE.MeshStandardNodeMaterial, paint: (c: N, skin: N, fuzz: N, open: N): N => T.Fn(() => {
    SKIN.assign(skin); FUZZ.assign(fuzz); OPEN.assign(open); FIBRE.assign(mix(vec3(lum(c)), c, 0.75).sqrt());
    return vec4(c, 1);
  })() };
}
