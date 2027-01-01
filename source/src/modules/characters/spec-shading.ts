import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { CURL } from './cards.ts';
import { EYE_AT, EYE_RIGHT, EYE_UP, blendOver, eyeAmbient, eyeDirect, eyeFrame, gaze, layerGraph, layerMaterial, sunk } from './eye-shade.ts';
import { plainIris, sampled } from './eyes.ts';
import { CALM_SIZE } from './micro.ts';
import { keyLight, microTex, worn, type Shaded } from './shading.ts';
import { control, hasControl } from './spec.ts';
import { FIBRES, LAYERS, SURF, packedMap } from './spec-surface.ts';

type N = any;
const T: N = TSL;
const { float, vec2, vec3, vec4, mix, max, min, abs, step, clamp, dot, normalize, cross, pow, select, smoothstep, int } = T;
const sat = (x: N): N => clamp(x, 0, 1);
const lum = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
const prop = (type: string, name: string): N => T.property(type, name);

const SKIN = prop('float', 'chrSkin'), EYE = prop('float', 'chrEye'), FUZZ = prop('float', 'chrFuzz'), THIN = prop('float', 'chrThin');
const OPEN = prop('float', 'chrOpen'), FLOW = prop('vec3', 'chrFlow'), STRAND = prop('float', 'chrStrand'), SHIFT = prop('float', 'chrShift');
const WEFT = prop('float', 'chrWeft'), LIE = prop('vec2', 'chrLie'), FIBRE = prop('vec3', 'chrFibre');
const MANE = prop('float', 'chrMane'), SCATTER = prop('float', 'chrScatter');

const INV_PI = 1 / Math.PI;

const onlyEyes = (f: () => void) => T.If(EYE.greaterThan(0.01), f);

class BodyLighting extends THREE.PhysicalLightingModel {
  private readonly full: boolean = true;
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    const n = T.normalView, V = T.positionViewDirection, alb = T.diffuseContribution;
    const nl = dot(n, L).toVar();
    const cavity = mix(1, OPEN, 0.45), scatter = this.full ? SKIN.mul(SCATTER) : SKIN, held = this.full ? min(scatter, 1.5) : SKIN;
    const stock = { ...input, lightColor: C.mul(vec3(held.mul(-0.2).add(1), held.mul(-0.12).add(1), held.mul(-0.1).add(1))).mul(sat(FUZZ).mul(-0.06).add(1)).mul(cavity).mul(this.full ? EYE.oneMinus() : 1) };
    if (this.full) {
      const broad = vec3(0).toVar();
      super.direct({ ...stock, reflectedLight: { ...R, directSpecular: broad } }, builder);
      T.If(SKIN.greaterThan(0.01), () => {
        const tight = T.BRDF_GGX({ lightDirection: L, f0: vec3(0.028), f90: float(1), roughness: clamp(T.roughness.mul(0.6), 0.28, 0.6) });
        broad.assign(broad.mul(SKIN.mul(-0.15).add(1)).add(stock.lightColor.mul(tight).mul(sat(nl)).mul(SKIN.mul(0.25))));
      });
      R.directSpecular.addAssign(broad);
      onlyEyes(() => eyeDirect(L, C, R, EYE, OPEN));
      const rim = pow(sat(dot(n, V)).oneMinus(), 2.5).mul(sat(dot(V, L.negate()).mul(0.7).add(0.4)));
      R.directSpecular.addAssign(C.mul(alb.sqrt().mul(0.6).add(0.03)).mul(rim.mul(MANE)).mul(cavity).mul(INV_PI));
    } else super.direct(stock, builder);

    const soft = normalize(mix(n, T.normalViewGeometry.add(n.mul(0.35)), 0.75)), ns = dot(soft, L).toVar();
    const wrap = vec3(0.45, 0.2, 0.15), scattered = sat(vec3(ns).add(wrap).div(wrap.add(1)));
    const extra = max(scattered.mul(scattered.mul(0.5).add(0.5)).sub(vec3(sat(nl)).mul(vec3(0.84, 0.94, 0.96))), 0);
    const depth = sat(lum(alb).mul(3).add(0.35));
    R.directDiffuse.addAssign(C.mul(alb.mul(extra).mul(depth.mul(0.8))).mul(scatter).mul(cavity).mul(INV_PI));
    const through = pow(sat(dot(V, L.add(n.mul(0.5)).negate())), 2).mul(THIN);
    R.directDiffuse.addAssign(C.mul(vec3(1, 0.3, 0.16)).mul(through).mul(alb.r.add(0.12)).mul(scatter).mul(INV_PI));

    const h = normalize(L.add(V)), nh = sat(dot(n, h)), nv = max(dot(n, V), 0.08), l1 = sat(nl.add(0.15).div(1.15));
    const sheen = pow(max(float(1).sub(nh.mul(nh)), 1e-4), 2.2).mul(0.9).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4)).mul(l1);
    const fibre = (this.full ? FIBRE : mix(vec3(lum(alb)), alb, 0.75).sqrt()).mul(0.55).add(0.03);
    R.directDiffuse.addAssign(C.mul(fibre).mul(min(sheen, 1.2)).mul(FUZZ).mul(0.32).mul(cavity));
    if (this.full) {
      const spill = max(sat(nl.add(0.35).div(1.35)).sub(sat(nl)), 0), through = sat(dot(V, L.negate()).mul(0.6).add(sat(nl.negate()).mul(0.6)));
      R.directDiffuse.addAssign(C.mul(alb).mul(spill.mul(sat(FUZZ)).add(through.mul(through).mul(WEFT).mul(alb.sqrt()))).mul(cavity).mul(INV_PI));
    }
    R.directDiffuse.addAssign(C.mul(alb).mul(sat(float(1).sub(nv)).mul(sat(nl)).mul(FUZZ).mul(0.35 * INV_PI)));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context;
    super.indirect(builder);
    const nv = sat(dot(T.normalView, T.positionViewDirection)), rim = pow(nv.oneMinus(), 3), alb = T.diffuseContribution;
    if (this.full) onlyEyes(() => eyeAmbient(irradiance, R, EYE));
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul((this.full ? FIBRE : mix(vec3(lum(alb)), alb, 0.8).sqrt())).mul(rim).mul(FUZZ).mul(0.33 * INV_PI));
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(alb).mul(rim).mul(SKIN).mul(0.12 * INV_PI));
  }
}

const kk = (t: N, h: N, e: number) => { const d = dot(t, h); return pow(max(float(1).sub(d.mul(d)), 1e-4).sqrt(), e).mul(smoothstep(-1, 0, d)); };

class HairLighting extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    super.direct({ ...input, lightColor: C.mul(STRAND.oneMinus()) }, builder);
    const n = T.normalView, V = T.positionViewDirection, t = FLOW, alb = T.diffuseContribution;
    const nl = dot(n, L), lit = C.mul(STRAND).mul(OPEN);
    const diff = sat(nl.add(0.45).div(1.45));
    const fwd = pow(sat(dot(V, L.negate())), 3).mul(STRAND).mul(LIE.x.mul(0.9).add(0.6));
    R.directDiffuse.addAssign(lit.mul(alb).mul(diff.mul(diff.mul(0.4).add(0.6)).add(fwd.mul(alb.sqrt()))).mul(INV_PI * 1.25));
    const h = normalize(L.add(V)), gate = sat(nl.add(0.2).mul(2.5));
    const t1 = normalize(t.add(n.mul(SHIFT.mul(0.25).sub(0.08)))), t2 = normalize(t.add(n.mul(SHIFT.mul(0.4).add(0.14))));
    const even = kk(t1, h, 50).mul(0.014), combed = kk(t1, h, 60).mul(0.014).add(kk(t1, h, 14).mul(0.003)).mul(clamp(SHIFT.mul(1.5).add(1), 0.5, 1.5));
    const s1 = vec3(select(LIE.y.lessThan(0), even, combed));
    const s2 = alb.sqrt().mul(kk(t2, h, 16).mul(0.06)).mul(SHIFT.add(0.75));
    const scatter = pow(sat(dot(n, h)), 5).mul(clamp(SHIFT.add(0.4), 0.1, 0.8)).mul(0.02);
    R.directSpecular.addAssign(lit.mul(s1.add(s2).mul(LIE.x.mul(0.65).add(0.35)).mul(abs(LIE.y)).add(scatter.mul(LIE.x.oneMinus()))).mul(gate));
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
  override setupLightingModel() { return new BodyLighting(); }
  override setupSpecular() {
    const fuzz = sat(FUZZ);
    const f0 = vec3(mix(mix(mix(mix(float(0.04), float(0.024), fuzz), float(0.02), MANE), float(0.028), SKIN), EYE_AT.w.mul(0.012), EYE));
    T.specularColor.assign(f0);
    T.specularColorBlended.assign(mix(f0, T.diffuseColor.rgb, T.metalness));
    T.specularF90.assign(mix(mix(mix(float(1), float(0.4), fuzz), float(0.22), MANE), EYE_AT.w.mul(0.3), EYE));
  }
}
class HairMaterial extends KeptMaterial {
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
interface Graph { base: N; carry(turn: (d: N) => N): void; finish(c: N): Nodes }
const graphs = new Map<string, Graph>(), finished = new WeakMap<object, Nodes>();

function liftShadow(amount: N): N {
  const n = T.normalWorldGeometry, away = sat(float(1).sub(dot(n, keyLight).mul(1.6)));
  return T.positionWorld.add(n.mul(float(amount).mul(away.add(0.2))));
}


const blank = (r: number, g: number, b: number) => sampled(new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1));
let blanks: { map: THREE.Texture; pack: THREE.Texture; relief: THREE.Texture } | null = null;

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

export const softEdged = (geo: THREE.BufferGeometry, src: THREE.MeshStandardMaterial, hero: boolean) =>
  hero && geo.userData.specRich === true && src.userData?.soft_edges === true && geo.userData.surf === 'hair' && !geo.userData.fringe && !!src.map;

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
  blanks ??= { map: blank(255, 255, 255), pack: blank(255, 255, 255), relief: blank(128, 128, 255) };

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
    mat.surfScale = v4(scale, 0, (src.normalScale?.x ?? 1) * +!!relief, (src.normalScale?.y ?? 1) * +!!relief * (d.flipNormal ? -1 : 1));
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
    mat.surfTune = v4(Math.min(src.alphaTest || 0.4, 0.4), 1, control(src.userData, 'sheen'), orc);
    mat.surfScale = v4(width, known ? known.mean : -1, known?.fill ?? 0.2, src.roughnessMap || known ? 1 : 0);
  }
  const g = graph;
  return { mat, key: `spec-${key}`, base: g.base, carry: g.carry, finish(base) {
    let done = finished.get(base);
    if (!done) finished.set(base, (done = g.finish(base)));
    Object.assign(mat, done);
    mat.vertexColors = false; mat.opacity = 1;
    mat.map = mat.normalMap = mat.roughnessMap = mat.metalnessMap = mat.aoMap = null;
    if (kind === 'layer') { blendOver(mat, THREE.OneFactor); mat.side = THREE.DoubleSide; mat.userData.weather = false; }
    else if (kind !== 'body') {
      mat.metalness = 0; mat.shadowSide = THREE.DoubleSide;
      if (kind === 'fringe' || kind === 'edge') { blendOver(mat, THREE.SrcAlphaFactor); mat.alphaTest = 0.02; }
      else { mat.transparent = false; mat.depthWrite = true; mat.alphaTest = Math.min(src.alphaTest || 0.4, 0.4); }
    }
  } };
}

function hairGraph(tex: N, texel: N, kind: 'hair' | 'fringe' | 'edge'): Omit<Graph, 'base'> {
  const soft = kind !== 'hair';
  const a = T.attribute('aSurf', 'vec4');
  const v = T.varyingProperty('vec4', 'vFlow'), jit = T.varying(T.fract(T.dot(T.positionGeometry, vec3(91.7, 57.3, 73.1))).sub(0.5), 'vJit');
  const len = T.length(v.xyz), strand = step(0.4, len);
  return {
    carry(turn) { const l = T.length(a.xyz); v.assign(vec4(T.transformNormalToView(turn(a.xyz.add(vec3(0, 1e-3, 0)))).mul(select(l.greaterThan(0.5), l, float(0))), a.w)); },
    finish(c) {
      const nrm = T.normalViewGeometry, s = worn('surfScale', 'vec4'), pack = readPack(), tune = worn('surfTune', 'vec4');
      const px = T.uv().mul(s.x), lod = max(T.log2(max(max(T.length(px.dFdx()), T.length(px.dFdy())), 1)), 0);
      const open = v.w.mul(pack.ao), shine = mix(float(1), clamp(float(1.65).sub(pack.rough.mul(1.08)), 0.55, 1.45), s.w).mul(tune.z.mul(mix(float(1), pack.metal.mul(2), tune.w))).add(0.01).mul(select(s.y.greaterThan(0), 1, -1));
      const here = lum(texel.rgb).add(0.004), ratio = here.div(max(s.y, 0).add(0.004)).add(here.div(lum(tex.sample(T.uv()).bias(3).rgb).add(0.004))).mul(0.5);
      const shift = select(s.y.greaterThan(0), jit.mul(0.2).add(clamp(T.log2(ratio).mul(0.5), -0.3, 0.3)), jit.mul(0.25).add(clamp(lum(c.rgb).sqrt().sub(0.22), -0.2, 0.2)));
      const filled = c.a.mul(mix(float(1), lod.mul(s.z).add(1), strand));
      const alpha = kind === 'edge' ? sat(smoothstep(0.04, tune.x, filled)).mul(sat(lod.mul(-0.4).add(1.4))) : soft ? sat(c.a.mul(lod.mul(0.08).add(1))) : filled;
      return {
        colorNode: T.Fn(() => {
          const t = v.xyz.sub(nrm.mul(dot(v.xyz, nrm))).toVar();
          FLOW.assign(normalize(t.add(cross(nrm, vec3(0.31, 0.12, 0.94)).mul(1e-3))));
          STRAND.assign(strand); OPEN.assign(open); LIE.assign(vec2(sat(len.sub(CURL).div(1 - CURL)), shine));
          SHIFT.assign(clamp(shift, -0.5, 0.5));
          return vec4(c.rgb.mul(mix(1, v.w, 0.4)), alpha);
        })(),
        normalNode: nrm, roughnessNode: mix(float(0.85), float(0.6), strand), metalnessNode: float(0), aoNode: open,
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
  const g = gaze(), at = extra.zw, e = eyeFrame(g, at), uv = T.uv();
  let seen: N = tex.sample(uv);
  if (bumps) {
    const ux = uv.dFdx(), uy = uv.dFdy();
    seen = tex.sample(uv.add(sunk(e, ux, uy).mul(step(0.5, surf.y)))).grad(ux, uy);
  }
  return { base: dress(seen), carry: g.carry, finish(c) {
    const [skin, eye, thin] = [surf.x, surf.y, surf.z.mul(surf.x)], scale = worn('surfScale', 'vec4'), set = worn('surfLook', 'vec4'), pack = readPack();
    const open = surf.w.mul(pack.ao), mane = sat(extra.x.sub(7.5)), fuzz = look4.y.mul(mix(float(1), pack.metal.mul(2), tune.w));
    const passes = mix(float(1), pack.metal, tune.w);
    let grain: N = float(0), slope: N = null, rvar: N = float(0);
    if (bumps) {
      const layer = int(min(extra.x, 7).add(0.5)), far = smoothstep(1.5, 4.5, T.positionView.z.negate()).oneMinus();
      const m = T.texture(microTex(), uv.mul(look4.x.mul(scale.x))).depth(layer);
      const on = far.mul(min(tune.x, 1)).mul(eye.add(mane).oneMinus()).max(0);
      grain = m.z.sub(0.5).mul(look4.w).mul(far).mul(mane.oneMinus());
      slope = m.xy.sub(0.5).mul(2).mul(look4.z.mul(far)).mul(mane.oneMinus());
      rvar = m.z.sub(0.5).mul(-0.12).add(m.w.sub(0.5).mul(0.06)).mul(on);
    }
    const lid = clamp(max(at.y, -0.05).add(0.05).mul(-1.5).add(0.88).sub(max(abs(at.x).sub(0.45), 0)), 0.32, 1);
    const raw = worn('surfRelief', 'texture').sample(uv).xy.mul(2).sub(1), nm = raw.mul(scale.zw);
    const bent = nm.mul(mane.mul(-0.35).add(1));
    const nrm = T.normalMap(vec3(slope ? bent.add(slope) : bent, max(float(1).sub(dot(raw, raw)), 0.02).sqrt()).mul(0.5).add(0.5));
    return {
      colorNode: T.Fn(() => {
        SKIN.assign(skin); EYE.assign(eye); FUZZ.assign(mix(fuzz, float(0.15), mane)); THIN.assign(thin.mul(passes)); MANE.assign(mane.mul(min(tune.z, 1.5)));
        SCATTER.assign(tune.y.mul(mix(float(0.35), float(1), passes))); OPEN.assign(open); WEFT.assign(surf.z.mul(skin.oneMinus()));
        EYE_RIGHT.assign(e.r); EYE_UP.assign(e.u); EYE_AT.assign(vec4(at, e.iris, smoothstep(set.w.sub(0.05), set.w.add(0.05), e.d)));
        const alb = c.rgb.mul(grain.add(1)), fibre = mix(vec3(lum(alb)), alb, 0.75).sqrt();
        FIBRE.assign(mix(fibre, sheen.xyz.mul(max(lum(fibre), 0.25)), stated.mul(0.5)));
        const ball = mix(alb, min(alb, vec3(0.6)).mul(vec3(0.95, 0.9, 0.88)), set.x).mul(mix(surf.w, lid, set.x.mul(0.7)));
        return vec4(mix(alb, ball, eye), 1);
      })(),
      roughnessNode: clamp(mix(select(extra.y.greaterThan(0.01), extra.y, mix(pack.rough, max(pack.rough, set.y), skin)).add(rvar).max(mane.mul(0.68)), float(0.08), eye), 0.05, 1),
      metalnessNode: pack.metal.mul(set.z),
      aoNode: mix(open, float(1), eye.mul(0.3)),
      normalNode: normalize(mix(nrm, e.coat, eye)),
      receivedShadowPositionNode: liftShadow(skin.mul(thin.mul(0.02).add(0.015)).add(0.012)),
    };
  } };
}

class CrowdLighting extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    const n = T.normalView, V = T.positionViewDirection, alb = T.diffuseContribution, nl = dot(n, L).toVar(), cavity = mix(1, OPEN, 0.45).toVar();
    super.direct({ ...input, lightColor: C.mul(vec3(SKIN.mul(-0.2).add(1), SKIN.mul(-0.12).add(1), SKIN.mul(-0.1).add(1))).mul(FUZZ.mul(-0.06).add(1)).mul(cavity) }, builder);
    const wrap = vec3(0.45, 0.2, 0.15), scattered = sat(vec3(nl).add(wrap).div(wrap.add(1)));
    const extra = max(scattered.mul(scattered.mul(0.5).add(0.5)).sub(vec3(sat(nl)).mul(vec3(0.84, 0.94, 0.96))), 0).mul(sat(lum(alb).mul(3).add(0.35)).mul(0.8)).mul(SKIN);
    const h = normalize(L.add(V)), nh = sat(dot(n, h)), nv = max(dot(n, V), 0.08), l1 = sat(nl.add(0.15).div(1.15));
    const sheen = pow(max(float(1).sub(nh.mul(nh)), 1e-4), 2.2).mul(0.9).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4)).mul(l1);
    const spill = max(sat(nl.add(0.35).div(1.35)).sub(sat(nl)), 0).add(sat(nv.oneMinus()).mul(sat(nl)).mul(0.35));
    R.directDiffuse.addAssign(C.mul(alb.mul(extra.add(spill.mul(FUZZ))).mul(INV_PI).add(FIBRE.mul(0.55).add(0.03).mul(min(sheen, 1.2)).mul(FUZZ).mul(0.32))).mul(cavity));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context;
    super.indirect(builder);
    const rim = pow(sat(dot(T.normalView, T.positionViewDirection)).oneMinus(), 3);
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(FIBRE.mul(FUZZ).mul(0.33).add(T.diffuseContribution.mul(SKIN).mul(0.12))).mul(rim).mul(INV_PI));
  }
}
class CrowdMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel() { return new CrowdLighting(); }
  override setupSpecular() {
    const f0 = vec3(mix(mix(float(0.04), float(0.024), FUZZ), float(0.028), SKIN));
    T.specularColor.assign(f0); T.specularColorBlended.assign(f0); T.specularF90.assign(mix(float(1), float(0.4), FUZZ));
  }
}
export function crowdLook() {
  return { mat: new CrowdMaterial() as THREE.MeshStandardNodeMaterial, paint: (c: N, skin: N, fuzz: N, open: N): N => T.Fn(() => {
    SKIN.assign(skin); FUZZ.assign(fuzz); OPEN.assign(open); FIBRE.assign(mix(vec3(lum(c)), c, 0.75).sqrt());
    return vec4(c, 1);
  })() };
}
