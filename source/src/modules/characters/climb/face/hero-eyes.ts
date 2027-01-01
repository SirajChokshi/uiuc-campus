
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { rigOf } from '../../detail/bind.ts';
import type { FaceForm } from '../shade/face-form.ts';
import { blendOver } from '../playershade/eye.ts';
import { INV_PI, ggx, lum, safeNorm, sat } from '../shade/light.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, mix, max, min, abs, clamp, dot, smoothstep } = T;
const worn = (k: string, type: string): N => T.reference(`material.${k}`, type, null);

export type HeroPart = 'strand' | 'film';
const partOf = (m: THREE.Material): HeroPart | null => {
  const v = m.userData?.hero_eyes;
  return v === 'strand' || v === 'film' ? v : null;
};
const pair = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && x.every((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1.5);

export function dressHeroEyes(pieces: { geometry: THREE.BufferGeometry; material: THREE.Material }[], told: unknown) {
  if (!told || typeof told !== 'object') return;
  const x = told as Record<string, unknown>;
  for (const { geometry: g, material: m } of pieces) {
    const part = partOf(m);
    if (part && (part === 'film' || g.attributes.color?.itemSize === 4)) g.userData.heroEyes = part;
  }
  const shut = x.shut, face = pieces.map((p) => p.geometry.userData.face as FaceForm | undefined).find(Boolean);
  const D = pieces.map((p) => rigOf(p.geometry)).find(Boolean);
  if (D && face && pieces.some((p) => p.geometry.userData.heroEyes) && Array.isArray(shut) && shut.length === 2 && shut.every(pair)) {
    const r = face.eye;
    D.lids = { up: shut.map((s) => s[0] * r), low: shut.map((s) => s[1] * r), r: [r, r] };
    for (const p of pieces) delete p.geometry.userData.lidRims;
  }
}

const upView = (): N => T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz;

class Kept extends THREE.MeshStandardNodeMaterial {
  override copy(source: this) {
    super.copy(source);
    for (const k in source) if (/^(surf|tint)/.test(k)) (this as N)[k] = (source as N)[k];
    return this;
  }
}

class StrandLighting extends THREE.PhysicalLightingModel {
  override direct({ lightDirection: L, lightColor: C, reflectedLight: R }: N) {
    const n = T.normalView, V = T.positionViewDirection, alb = max(T.diffuseContribution, 0.003);
    const nl = sat(dot(n, L).mul(0.6).add(0.4));
    R.directDiffuse.addAssign(C.mul(alb).mul(nl).mul(INV_PI));
    const H = safeNorm(L.add(V));
    R.directSpecular.addAssign(C.mul(min(ggx(sat(dot(n, H)), nl, sat(dot(n, V)), float(0.4)).mul(0.015), 0.05)));
  }
  override indirect(builder: N) {
    const { irradiance: irr, ambientOcclusion: ao, reflectedLight: R } = builder.context;
    const alb = max(T.diffuseContribution, 0.003), up = dot(T.normalView, upView());
    R.indirectDiffuse.assign(irr.mul(ao).mul(alb).mul(up.mul(0.35).add(1)).mul(INV_PI));
    R.indirectSpecular.assign(vec3(lum(irr)).mul(INV_PI * 0.008));
  }
}
class StrandMaterial extends Kept {
  override setupLightingModel() { return new StrandLighting(); }
  override setupSpecular() { const f0 = vec3(0.02); T.specularColor.assign(f0); T.specularColorBlended.assign(f0); T.specularF90.assign(float(0.2)); }
}

const WET = T.property('float', 'heroWet') as N;
class FilmLighting extends THREE.PhysicalLightingModel {
  override direct({ lightDirection: L, lightColor: C, reflectedLight: R }: N) {
    const n = T.normalView, V = T.positionViewDirection, H = safeNorm(L.add(V));
    const s = ggx(sat(dot(n, H)), sat(dot(n, L).add(0.3)), sat(dot(n, V)), float(0.15)).mul(0.02);
    R.directSpecular.addAssign(C.mul(min(s, 0.12)).mul(WET));
  }
  override indirect(builder: N) {
    const { irradiance: irr, reflectedLight: R } = builder.context;
    const r = T.reflect(T.positionViewDirection.negate(), T.normalView), sky = smoothstep(-0.3, 0.5, dot(r, upView()));
    R.indirectSpecular.assign(vec3(irr).mul(INV_PI).mul(mix(float(0.04), float(0.16), sky)).mul(WET));
    R.indirectDiffuse.assign(vec3(0));
  }
}
class FilmMaterial extends Kept {
  override setupLightingModel() { return new FilmLighting(); }
  override setupSpecular() { const f0 = vec3(0.025); T.specularColor.assign(f0); T.specularColorBlended.assign(f0); T.specularF90.assign(float(0.4)); }
  override setupOutput(builder: THREE.NodeBuilder, out: N): N {
    const fog = (builder as N).fogNode;
    if (!fog) return out;
    return T.Fn(() => {
      const o = vec4(out).toVar(), through = (v: number) => { T.output.assign(vec4(v, v, v, 1)); return vec4(T.isolate(fog)).g.toVar(); };
      return vec4(o.rgb.mul(sat(through(1).sub(through(0)))), o.a);
    })();
  }
}

type Nodes = Partial<Record<'colorNode' | 'normalNode' | 'roughnessNode' | 'metalnessNode' | 'aoNode', N>>;
interface Graph { base: N; finish(c: N): Nodes }
const graphs = new Map<HeroPart, Graph>(), finished = new WeakMap<object, Nodes>();

function strandGraph(): Graph {
  const uv = T.uv(), tint = worn('surfTint', 'vec4'), own = T.attribute('color', 'vec4');
  return { base: vec4(tint.rgb.mul(own.rgb), own.a), finish(c) {
    const across = abs(uv.x.mul(2).sub(1)), w = max(T.fwidth(uv.x), 1e-3);
    const cover = smoothstep(0.3, 1.0, across).oneMinus().mul(clamp(float(0.6).div(w), 0.3, 1));
    const along = smoothstep(0.0, 0.05, uv.y).mul(smoothstep(0.65, 1.0, uv.y).oneMinus());
    return {
      colorNode: vec4(c.rgb.mul(mix(float(0.85), float(1.15), uv.y)), cover.mul(along).mul(c.a).mul(tint.w)),
      roughnessNode: float(0.6), metalnessNode: float(0), aoNode: float(1), normalNode: T.normalViewGeometry,
    };
  } };
}

function filmGraph(): Graph {
  const uv = T.uv(), tint = worn('surfTint', 'vec4');
  return { base: vec4(tint.rgb, 1), finish() {
    const cover = sat(uv.x);
    return {
      colorNode: T.Fn(() => { WET.assign(sat(uv.y).mul(tint.w)); return vec4(tint.rgb.mul(cover), cover); })(),
      roughnessNode: float(0.1), metalnessNode: float(0), aoNode: float(1), normalNode: T.normalViewGeometry,
    };
  } };
}

export function shadeHeroEyes(src: THREE.MeshStandardMaterial, part: HeroPart) {
  let graph = graphs.get(part);
  if (!graph) graphs.set(part, (graph = part === 'strand' ? strandGraph() : filmGraph()));
  const mat: N = part === 'strand' ? new StrandMaterial() : new FilmMaterial();
  const c = src.color ?? new THREE.Color(1, 1, 1);
  mat.surfTint = new THREE.Vector4(c.r, c.g, c.b, src.opacity ?? 1);
  const g = graph;
  return { mat: mat as THREE.MeshStandardNodeMaterial, key: `hero-${part}`, base: g.base, finish(base: N) {
    let done = finished.get(base);
    if (!done) finished.set(base, (done = g.finish(base)));
    Object.assign(mat, done);
    mat.vertexColors = false; mat.opacity = 1;
    mat.map = mat.normalMap = mat.roughnessMap = mat.metalnessMap = mat.aoMap = null;
    mat.side = THREE.FrontSide;
    if (part === 'film') { blendOver(mat, THREE.OneFactor); mat.userData.weather = false; }
    else { blendOver(mat, THREE.SrcAlphaFactor); mat.alphaTest = 0.01; }
  } };
}
