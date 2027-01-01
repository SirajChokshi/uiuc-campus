import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { outerShade } from './rendering/outer.ts';
import { MICRO_SIZE, microTexture } from './micro.ts';
import { spareRelief } from './hillclimb/mem-spare.ts';
import { foldLayers } from './climb/pose/folds/pattern.ts';
import { withYarn } from './climb/shade/yarn.ts';
import { shadeSpec } from './climb/shade/body.ts';
import { shadeSpec as shadePlayer } from './climb/playershade/body.ts';
import { bakeStrandsWhen as bakePlayerStrandsWhen } from './climb/playershade/hair-strands.ts';
import { leaveBody } from './climb/shade/lean.ts';
import { ormNodes, sharedOrm } from './climb/shade/orm.ts';
import { bakeStrandsWhen } from './climb/shade/hair-strands.ts';
import { SURF } from './surface.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, mix, max, min, abs, step, clamp, dot, normalize, cross, pow, select, smoothstep, floor, int } = T;
const sat = (x: N): N => clamp(x, 0, 1);
const lum = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
const prop = (type: string, name: string): N => T.property(type, name);

const SKIN = prop('float', 'chrSkin'), EYE = prop('float', 'chrEye'), FUZZ = prop('float', 'chrFuzz'), THIN = prop('float', 'chrThin');
const OPEN = prop('float', 'chrOpen'), FLOW = prop('vec3', 'chrFlow'), STRAND = prop('float', 'chrStrand'), SHIFT = prop('float', 'chrShift');

export const keyLight = T.uniform(new THREE.Vector3(0.4, 0.8, 0.3)).setGroup(T.renderGroup) as N & { value: THREE.Vector3 };

interface Look { rich: boolean }
let look: Look | null = null, micro: THREE.DataArrayTexture | null = null;
export function enableShading(rich: boolean) { look = { rich }; bakeStrandsWhen(rich); bakePlayerStrandsWhen(rich); }
export const shadingOn = () => !!look;
let calm = false;
export const calmMicro = () => { calm = true; };
export const microTex = () => (micro ??= spareRelief(withYarn(microTexture(calm, foldLayers))));

const INV_PI = 1 / Math.PI;

class BodyLighting extends THREE.PhysicalLightingModel {
  override direct(input: N, builder: N) {
    const { lightDirection: L, lightColor: C, reflectedLight: R } = input;
    const n = T.normalView, V = T.positionViewDirection, alb = T.diffuseContribution;
    const nl = dot(n, L).toVar();
    const cavity = mix(1, OPEN, 0.45);
    super.direct({ ...input, lightColor: C.mul(vec3(SKIN.mul(-0.2).add(1), SKIN.mul(-0.12).add(1), SKIN.mul(-0.1).add(1))).mul(FUZZ.mul(-0.06).add(1)).mul(cavity) }, builder);

    const soft = normalize(mix(n, T.normalViewGeometry.add(n.mul(0.35)), 0.75)), ns = dot(soft, L).toVar();
    const wrap = vec3(0.45, 0.2, 0.15), scattered = sat(vec3(ns).add(wrap).div(wrap.add(1)));
    const extra = max(scattered.mul(scattered.mul(0.5).add(0.5)).sub(vec3(sat(nl)).mul(vec3(0.84, 0.94, 0.96))), 0);
    const depth = sat(lum(alb).mul(3).add(0.35));
    R.directDiffuse.addAssign(C.mul(alb.mul(extra).mul(depth.mul(0.8))).mul(SKIN).mul(cavity).mul(INV_PI));
    const through = pow(sat(dot(V, L.add(n.mul(0.5)).negate())), 2).mul(THIN);
    R.directDiffuse.addAssign(C.mul(vec3(1, 0.3, 0.16)).mul(through).mul(alb.r.add(0.12)).mul(SKIN).mul(INV_PI));

    const h = normalize(L.add(V)), nh = sat(dot(n, h)), nv = max(dot(n, V), 0.08), l1 = sat(nl.add(0.15).div(1.15));
    const sheen = pow(max(float(1).sub(nh.mul(nh)), 1e-4), 2.2).mul(0.9).div(l1.add(nv).sub(l1.mul(nv)).mul(4).add(0.4)).mul(l1);
    const fibre = mix(vec3(lum(alb)), alb, 0.75).sqrt().mul(0.55).add(0.03);
    R.directDiffuse.addAssign(C.mul(fibre).mul(min(sheen, 1.2)).mul(FUZZ).mul(0.32).mul(cavity));
    R.directDiffuse.addAssign(C.mul(alb).mul(sat(float(1).sub(nv)).mul(sat(nl)).mul(FUZZ).mul(0.35 * INV_PI)));
  }
  override indirect(builder: N) {
    const { irradiance, ambientOcclusion, reflectedLight: R } = builder.context;
    super.indirect(builder);
    const nv = sat(dot(T.normalView, T.positionViewDirection)), rim = pow(nv.oneMinus(), 3), alb = T.diffuseContribution;
    R.indirectDiffuse.addAssign(irradiance.mul(ambientOcclusion).mul(mix(vec3(lum(alb)), alb, 0.8).sqrt()).mul(rim).mul(FUZZ).mul(0.33 * INV_PI));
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
    const fwd = pow(sat(dot(V, L.negate())), 3).mul(STRAND).mul(1.5);
    R.directDiffuse.addAssign(lit.mul(alb).mul(diff.mul(diff.mul(0.4).add(0.6)).add(fwd.mul(alb.sqrt()))).mul(INV_PI * 1.25));
    const h = normalize(L.add(V)), gate = sat(nl.add(0.2).mul(2.5));
    const t1 = normalize(t.add(n.mul(SHIFT.mul(0.25).sub(0.08)))), t2 = normalize(t.add(n.mul(SHIFT.mul(0.4).add(0.14))));
    const s1 = vec3(kk(t1, h, 50).mul(0.014)), s2 = alb.sqrt().mul(kk(t2, h, 16).mul(0.06)).mul(SHIFT.add(0.75));
    R.directSpecular.addAssign(lit.mul(s1.add(s2)).mul(gate));
  }
}


class BodyMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel() { return new BodyLighting(); }
  override setupSpecular() {
    const f0 = vec3(mix(mix(mix(float(0.04), float(0.024), FUZZ), float(0.028), SKIN), float(0.03), EYE));
    T.specularColor.assign(f0);
    T.specularColorBlended.assign(mix(f0, T.diffuseColor.rgb, T.metalness));
    T.specularF90.assign(mix(float(1), float(0.4), FUZZ));
  }
}
class HairMaterial extends THREE.MeshStandardNodeMaterial {
  override setupLightingModel() { return new HairLighting(); }
  override setupSpecular() {
    const f0 = vec3(0.02);
    T.specularColor.assign(f0); T.specularColorBlended.assign(f0); T.specularF90.assign(float(0.25));
  }
}

const table = (rows: number[][]) => T.uniformArray(rows[0].map((_, i) => new THREE.Vector4(rows[0][i], rows[1][i], rows[2][i], rows[3][i])), 'vec4').setGroup(T.renderGroup);
const KINDS = table([[...MICRO_SIZE, 0.05, 0.05].map((m) => 1 / m),
  [0.8, 0.55, 1, 0.05, 0.15, 0, 0.5, 0, 0, 0.3], [0.18, 0.28, 0.32, 0.25, 0.08, 0.08, 0.15, 0.25, 0, 0], [0.08, 0.16, 0.16, 0.08, 0.03, 0.03, 0.07, 0.06, 0, 0]]);

export const worn = (k: string, type: string): N => T.reference(`material.${k}`, type, null);

type Nodes = Partial<Record<'colorNode' | 'normalNode' | 'roughnessNode' | 'metalnessNode' | 'aoNode' | 'maskShadowNode' | 'receivedShadowPositionNode', N>>;
interface Graph { base: N; carry?(turn: (d: N) => N): void; finish(c: N): Nodes }
const graphs = new Map<string, Graph>(), finished = new WeakMap<object, Nodes>();
type Build = (texel: N) => Omit<Graph, 'base'>;

export interface Shaded {
  mat: THREE.MeshStandardNodeMaterial;
  key: string;
  base: N;
  carry?(turn: (d: N) => N, bent?: N): void;
  shared?: boolean;
  finish(base: N): void;
}

function liftShadow(amount: N): N {
  const n = T.normalWorldGeometry, away = sat(float(1).sub(dot(n, keyLight).mul(1.6)));
  return T.positionWorld.add(n.mul(float(amount).mul(away.add(0.2))));
}

export function shade(geo: THREE.BufferGeometry | undefined, src: THREE.MeshStandardMaterial, edge = false): Shaded | null {
  if (look && geo?.userData.spec) { const s = (geo.userData.player ? shadePlayer : shadeSpec)(geo, src, edge, look.rich); if (s && geo.userData.surf !== 'body') leaveBody(s.carry); return s; }
  if (!look || !geo?.userData.surf || !src.map || src.transparent) return null;
  const given = outerShade(geo, src);
  if (given) return given;
  const hair = geo.userData.surf === 'hair', own = !!(src.vertexColors && geo.attributes.color), authored = !!geo.userData.surfAuthored;
  const ao = !!src.aoMap, bumps = look.rich, relief = bumps && !!src.normalMap;
  const orm = hair ? 0 : sharedOrm(src);
  const key = hair ? `hair${+own}` : `body${+own}${+authored}${+ao}${+bumps}${+relief}${orm || ''}`;
  let graph = graphs.get(key);
  if (!graph) {
    const texel = worn('map', 'texture').sample(T.uv()).mul(worn('surfTint', 'vec4'));
    const base = own ? vec4(texel.rgb.mul(T.attribute('color', 'vec3')), texel.a) : texel;
    graphs.set(key, (graph = { base, ...(hair ? hairGraph : bodyGraph(authored, ao, bumps, relief, orm))(texel) }));
  }
  const mat: N = hair ? new HairMaterial() : new BodyMaterial();
  const c = src.color;
  mat.surfTint = c ? new THREE.Vector4(c.r, c.g, c.b, src.opacity) : new THREE.Vector4(1, 1, 1, 1);
  if (hair) {
    mat.surfScale = new THREE.Vector4((src.map.image as { width: number } | null)?.width ?? 1024, 1 / 0.09, 0, 0);
  } else {
    const scale = geo.userData.metresPerUv ?? 1;
    mat.surfScale = new THREE.Vector4(scale, scale / 0.09, src.normalScale?.x ?? 1, src.normalScale?.y ?? 1);
    if (relief) mat.surfRelief = src.normalMap;
  }
  if (hair) leaveBody(graph.carry);
  return { mat, key, base: graph.base, carry: graph.carry, finish(base) {
    let done = finished.get(base);
    if (!done) finished.set(base, (done = graph.finish(base)));
    Object.assign(mat, done);
    mat.vertexColors = false;
    if (hair) {
      mat.alphaTest = Math.min(src.alphaTest || 0.4, 0.4);
      mat.normalMap = null; mat.metalness = 0;
      mat.shadowSide = THREE.DoubleSide;
    } else if (bumps) mat.normalMap = null;
  } };
}
const hairGraph: Build = (texel) => {
  const a = T.attribute('aSurf', 'vec4');
  const v = T.varyingProperty('vec4', 'vFlow'), jit = T.varying(T.fract(T.dot(T.positionGeometry, vec3(91.7, 57.3, 73.1))).sub(0.5), 'vJit');
  const strand = step(0.5, T.length(v.xyz));
  return {
    carry(turn) { const on = step(0.5, T.length(a.xyz)); v.assign(vec4(T.transformNormalToView(turn(a.xyz.add(vec3(0, 1e-3, 0)))).mul(on), a.w)); },
    finish(c) {
      const nrm = T.normalViewGeometry;
      const px = T.uv().mul(worn('surfScale', 'vec4').x);
      const lod = max(T.log2(max(max(T.length(px.dFdx()), T.length(px.dFdy())), 1)), 0);
      return {
        colorNode: T.Fn(() => {
          const t = v.xyz.sub(nrm.mul(dot(v.xyz, nrm))).toVar();
          FLOW.assign(normalize(t.add(cross(nrm, vec3(0.31, 0.12, 0.94)).mul(1e-3))));
          STRAND.assign(strand); OPEN.assign(v.w); SHIFT.assign(jit.mul(0.25).add(clamp(lum(c.rgb).sqrt().sub(0.22), -0.2, 0.2)));
          return vec4(c.rgb.mul(mix(1, v.w, 0.4)), c.a.mul(mix(float(1), lod.mul(0.2).add(1), strand)));
        })(),
        normalNode: nrm, roughnessNode: float(0.6), metalnessNode: float(0), aoNode: v.w,
        maskShadowNode: texel.a.greaterThan(0.55).and(strand.greaterThan(0.5)),
        receivedShadowPositionNode: liftShadow(strand.mul(0.035).add(0.005)),
      };
    } };
};

const bodyGraph = (authored: boolean, ao: boolean, bumps: boolean, relief: boolean, orm = 0): Build => () => {
  const a = T.attribute('aSurf', 'vec4');
  const is = (k: number) => step(abs(a.x.sub(k)), 0.5), row = KINDS.element(int(a.x.add(0.5)));
  const surf = T.varying(vec4(is(SURF.skin), is(SURF.eye), a.y, a.z), 'vSurf');
  const weave = T.mix(a.y.oneMinus(), float(1), is(SURF.skin));
  const look4 = T.varying(vec4(row.x, row.y, row.z.mul(weave), row.w.mul(weave)), 'vKind');
  const extra = T.varying(vec4(min(a.x, 7), a.w, 0, 0), 'vKind2');
  return { finish(c) {
    const [skin, eye, thin] = [surf.x, surf.y, surf.z], scale = worn('surfScale', 'vec4');
    const maps = ormNodes(orm), open = ao ? surf.w.mul(maps.ao) : surf.w, fuzz = look4.y;
    let grain: N = float(0), slope: N = null, rvar: N = float(0);
    if (bumps) {
      const layer = int(extra.x.add(0.5)), far = smoothstep(1.5, 4.5, T.positionView.z.negate()).oneMinus();
      const m = T.texture(microTex(), T.uv().mul(look4.x.mul(scale.x))).depth(layer);
      const slow = T.texture(microTex(), T.uv().mul(scale.y)).depth(layer);
      grain = m.z.sub(0.5).mul(look4.w).mul(far);
      slope = m.xy.sub(0.5).mul(2).mul(look4.z.mul(far));
      rvar = m.z.sub(0.5).mul(-0.12).mul(far).add(slow.w.sub(0.5).mul(0.14)).mul(eye.oneMinus());
    }
    const out: Nodes = { colorNode: T.Fn(() => {
      SKIN.assign(skin); EYE.assign(eye); FUZZ.assign(fuzz); THIN.assign(thin); OPEN.assign(open);
      const alb = c.rgb.mul(grain.add(1));
      const e = authored ? alb.mul(surf.w) : min(alb, vec3(0.6)).mul(vec3(0.95, 0.88, 0.84)).mul(surf.w);
      return vec4(mix(alb, e, eye), 1);
    })() };
    const r0 = authored ? select(extra.y.greaterThan(0.01), extra.y, maps.rough) : mix(mix(maps.rough, max(maps.rough, 0.55), skin), float(0.07), eye);
    out.roughnessNode = clamp(r0.add(rvar), 0.05, 1);
    out.aoNode = open;
    if (maps.metal) out.metalnessNode = maps.metal;
    if (slope) {
      const nm = relief ? worn('surfRelief', 'texture').sample(T.uv()).xyz.mul(2).sub(1).mul(vec3(scale.z, scale.w, 1)) : vec3(0, 0, 1);
      out.normalNode = T.normalMap(vec3(nm.xy.add(slope), nm.z).mul(0.5).add(0.5));
    }
    out.receivedShadowPositionNode = liftShadow(skin.mul(thin.mul(0.02).add(0.015)).add(0.012));
    return out;
  } };
};

export const generatedMaterial = (): THREE.MeshStandardNodeMaterial => {
  const m = new BodyMaterial(); m.receivedShadowPositionNode = liftShadow(SKIN.mul(0.012).add(0.002)); return m;
};
export const setSurface = (skin: number | N, eye: number | N, fuzz: number | N, thin: number | N, open: number | N) => {
  SKIN.assign(skin); EYE.assign(eye); FUZZ.assign(fuzz); THIN.assign(thin); OPEN.assign(open);
};
