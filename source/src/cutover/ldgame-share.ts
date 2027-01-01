


import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { lacquer } from '../modules/vehicles/climb/bold/lacquer.ts';
import { cabinLit } from '../modules/vehicles/climb/research/cabinglow.ts';
import { battered, channelOf, finished, held, reflectAround, roadFilm } from '../modules/vehicles/coating.ts';
import { mar, traces, type Traces } from '../modules/vehicles/crumple.ts';
import { atlas } from '../modules/vehicles/decals.ts';
import { HURT, laid } from '../modules/vehicles/drive-shader/gate.ts';
import { wetU, type Parts, type Skin } from '../modules/vehicles/material.ts';
import { unpack } from '../modules/vehicles/popin/cars-dither.ts';
import { markDither } from '../modules/vehicles/popin/cars-fade.ts';
import { sheenModel } from '../modules/vehicles/popin/parked-sheen.ts';
import { farModel } from '../modules/vehicles/r-daycar-paint3.ts';
import { noteRecipe, recipeOf } from '../modules/vehicles/stall-ahead.ts';
import { dress, sharable, shared } from '../modules/vehicles/stall-shared.ts';
import { marLens } from '../modules/vehicles/wreck/lamps/shading.ts';
import { MARK } from './ldgame-pipes.ts';

type N = any;
const T: N = TSL;
const { float, vec3, vec4, max, mix, smoothstep, step, saturate, If } = T;

const col: N = T.attribute('vcol', 'vec3'), surf: N = T.attribute('surf', 'vec4'), rig: N = T.attribute('rig', 'vec4');

class Choice extends (THREE as N).Node {
  on: N; a: N; b: N;
  constructor(on: N, a: N, b: N) { super(); this.on = on; this.a = a; this.b = b; }
  generateNodeType(builder: N) {
    const x = this.a.getNodeType(builder), y = this.b.getNodeType(builder);
    return builder.getTypeLength(y) > builder.getTypeLength(x) ? y : x;
  }
  generate(builder: N, output: string) {
    const type = this.getNodeType(builder);
    const a = this.a.build(builder, type), b = this.b.build(builder, type), on = this.on.build(builder, 'bool');
    return builder.format(`( ${builder.getTernary(on, a, b)} )`, type, output);
  }
}
const pick = (on: N, a: N, b: N): N => T.nodeObject(new Choice(on, a, b)).toVar();

interface Finish { color: N; rough: N; metal: N; coat: N; gloss: N; ao: N }
interface Graph { nodes: Record<string, N>; d: Traces; normal: N; coatNormal: N | null; layer: N | null; car: N; skinned: N; move: (m: THREE.NodeMaterial) => void }

class EitherLight extends THREE.PhysicalLightingModel {
  on: N; a: N; b: N; shine: N; keep: N; coat: N; smooth: N;
  layer: N;
  constructor(on: N, a: N, b: N) { super(); this.on = on; this.a = a; this.b = b; this.layer = a.layer; }

  override indirect(builder: N) {
    const me = this as N, P: N = THREE.PhysicalLightingModel.prototype;
    for (const k of ['dfg', 'multiScatteringCompensation', 'totalScatteringDielectric']) for (const m of [this.a, this.b]) if (m) m[k] = me[k];
    for (const v of [T.normalView, T.normalWorld, T.positionViewDirection]) vec3(v).toVar();
    T.getRoughness({ roughness: float(0.05) }).toVar();

    const R = builder.context.reflectedLight;
    R.indirectDiffuse.toStack(); R.indirectSpecular.toStack(); builder.context.radiance.toStack();
    this.shine = vec3(0).toVar(); this.keep = float(1).toVar(); this.coat = float(0).toVar(); this.smooth = float(0).toVar();
    const take = (m: N) => { m.indirect(builder); if (m.shine) { this.shine.assign(m.shine); this.keep.assign(m.keep); } };
    If(this.on, () => { take(this.a); this.coat.assign(this.a.coat); this.smooth.assign(this.a.smooth); })
      .Else(() => {
        if (!this.b) { P.indirect.call(me, builder); return; }
        take(this.b);
        if (this.b.shine) this.coat.assign(surf.z.sub(step(1.5, surf.z).mul(2)));
      });
  }

  override finish(builder: N) {
    super.finish(builder);
    const out = builder.context.outgoingLight;
    out.assign(out.mul(this.keep).add(this.shine));
    const coat = pick(this.on, this.coat, float(0));
    T.metalness.assign(pick(this.on, T.metalness.mul(coat.mul(0.45).oneMinus()), T.metalness));
    T.roughness.assign(pick(this.on, mix(T.roughness, this.smooth, coat.mul(0.75)), T.roughness));
  }
}

function graph(P: Parts, physical: boolean): Graph {
  const { inp, harm: w } = P, any = shared(), glossy = P.glossy && !physical;
  const K: N = T.reference('material._ldKind', 'vec4', null), F4: N = vec4(K).toVar(MARK);
  const car = K.x, skinned = F4.y, isCar = F4.x.greaterThan(0.5), isSkin = skinned.greaterThan(0.5), rides = car.oneMinus();

  const t: N = T.reference('material._ldMap', 'texture', null).sample(T.uv());
  const cut = unpack(P.look), look: N = cut.look;

  const ch = pick(car.greaterThan(0.5), channelOf(surf.w), surf.w);
  const carried: N = T.varying(vec4(inp.tint.xyz, P.glowOf(ch, inp.lamp.x, any.cabin.mul(rides))));
  const tint = carried.xyz, glow = carried.w.mul(w.alive);
  const paint = step(1.5, surf.z), coat = surf.z.sub(paint.mul(2)), p = T.positionGeometry;
  const burnt = smoothstep(0.9, 1.0, look.x);
  const o: N = any.orm, rough = surf.x.mul(o.g), metal = surf.y.mul(o.b);
  const d = traces(w, physical, F4.x.oneMinus());

  const albedo = col.mul(t.rgb);
  const wheel = step(0.5, rig.w).mul(step(rig.w, 2.5));
  const grime = physical ? roadFilm(look.z.mul(1.6), wheel).film.mul(0.5) : smoothstep(0.7, 0.15, p.y).mul(look.z).mul(0.4);
  const wear = max(burnt, grime);
  const plain: Finish = { color: mix(mix(albedo, albedo.mul(tint), paint), vec3(0.17, 0.15, 0.13), grime), rough: mix(mix(rough, rough.mul(0.6), wetU), float(0.8), wear), metal: metal.mul(wear.oneMinus()), coat: coat.mul(wear.oneMinus()), gloss: float(0.04), ao: any.ao };
  const sheet = pick(isSkin, max(paint, smoothstep(0.75, 0.5, rough).mul(step(0.5, channelOf(surf.w)).oneMinus())), paint);

  let F!: { s: Finish; paint: N; open: N }, g: N;
  held.traces = d;
  held.batter = (_, s, pt, op) => { F = { s, paint: pt, open: op }; return s; };
  try { g = finished({ t, tint, rough, metal, ao: any.ao, coat, paint, glow, dirt: look.z, wet: wetU, w, burnt, detail: physical, sheen: glossy }); }
  finally { held.traces = held.batter = undefined; }
  const both = (k: keyof Finish): N => pick(isCar, F.s[k], plain[k]);
  const s: Finish = { color: both('color'), rough: both('rough'), metal: both('metal'), coat: both('coat'), gloss: both('gloss'), ao: both('ao') };

  const used = { ao: true, coat: physical || glossy, gloss: physical };
  const hurt: Finish = laid('crashLaid', HURT.greaterThan(0.5), s, [pick(isCar, F.paint, sheet), pick(isCar, F.open, float(1))], (b, pt, op) => {
    const r = battered(d, b, pt, op), l = marLens(r);
    return { ...r, color: pick(isCar, r.color, l.color), rough: pick(isCar, r.rough, l.rough), metal: pick(isCar, r.metal, l.metal), coat: pick(isCar, r.coat, l.coat), ao: pick(isCar, r.ao, l.ao) };
  }, used);

  const color = mix(hurt.color, vec3(0.03), burnt.mul(0.8));
  const alpha = pick(F4.z.greaterThan(0), cut.keep.mul(t.a), cut.keep);
  const lamps = albedo.max(col.mul(0.6));
  const glowOut = pick(any.cabin.greaterThan(0.5), cabinLit(glow, lamps, albedo, surf.w), pick(isSkin, lamps, albedo).mul(glow));
  const plainAo = physical ? hurt.ao : pick(any.hasAo.greaterThan(0.5), hurt.ao, float(1));

  const L: N = lacquer({ ...g, colorNode: vec4(color, 1), roughnessNode: hurt.rough, metalnessNode: hurt.metal, aoNode: saturate(hurt.ao), ...(physical && { clearcoatRoughnessNode: hurt.gloss }) }, physical);
  const nodes: Record<string, N> = {
    colorNode: vec4(pick(isCar, L.colorNode.rgb, color), alpha), roughnessNode: pick(isCar, L.roughnessNode, hurt.rough), metalnessNode: hurt.metal,
    aoNode: pick(isCar, L.aoNode, plainAo), emissiveNode: pick(isCar, L.emissiveNode, glowOut),
    ...(physical && { clearcoatNode: hurt.coat, clearcoatRoughnessNode: pick(isCar, L.clearcoatRoughnessNode, hurt.gloss) }),
    alphaTestNode: max(F4.z, 0),
  };
  const layer: N | null = glossy ? hurt.coat : null;
  const coatNormal = physical ? T.normalize(vec3(pick(isCar, any.normal, T.normalView)).add(d.bend)) : null;
  return { nodes, d, normal: any.normal, coatNormal, layer, car: isCar, skinned, move: P.motion(rides) };
}

const graphs = new WeakMap<object, Map<boolean, Graph>>();
export const shareStats = { materials: 0, graphs: 0, apart: 0 };

const usual = (t: N) => t?.isTexture === true && t.type === THREE.UnsignedByteType && !t.isCompressedArrayTexture && !t.isDataArrayTexture && !t.isData3DTexture && !t.isCubeTexture && !(t.minFilter === THREE.NearestFilter && t.magFilter === THREE.NearestFilter);

export function sharedSolid(owner: object, parts: () => Parts, physical: boolean, skin: Skin | null): THREE.MeshStandardNodeMaterial | null {
  const map = skin ? skin.map : atlas();
  if (!usual(map) || (skin && !sharable(skin))) { shareStats.apart++; return null; }
  const cut = !!skin && skin.alphaTest > 0;
  let mine = graphs.get(owner);
  if (!mine) graphs.set(owner, (mine = new Map()));
  let g = mine.get(physical);
  if (!g) { mine.set(physical, (g = graph(parts(), physical))); shareStats.graphs++; }
  shareStats.materials++;

  const m: N = physical ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial();
  Object.assign(m, g.nodes);
  const car = !!skin?.finish;
  dress(m, skin ?? { map, orm: null, normal: null, ao: false, alphaTest: 0, double: false });
  if (car) m._skinHas.z = 0;
  m._ldMap = map;
  markDither(m);
  m._ldKind = new THREE.Vector4(+car, +!!skin, cut ? skin!.alphaTest : -1, 0);
  if (skin) {
    m.map = skin.map;
    if (car) for (const t of [skin.map, skin.orm, skin.normal]) if (t) t.anisotropy = 8;
    if (cut) m.alphaTest = skin.alphaTest;
    if (skin.double) m.side = THREE.DoubleSide;
  }
  m.normalNode = g.normal;
  mar(m, g.d.fill, physical ? g.d.bend : null, { base: g.normal, coat: true });
  if (physical) { m.clearcoatNormalNode = g.coatNormal; reflectAround(m); }
  else {
    const G = g;
    if (G.layer) m.setupLightingModel = () => new EitherLight(G.car, sheenModel(G.layer), farModel(G.skinned));
    else if (farModel(G.skinned)) m.setupLightingModel = () => farModel(G.skinned);
  }
  g.move(m);
  const was = m.customProgramCacheKey.bind(m);
  m.customProgramCacheKey = () => `${was()}:ld`;
  noteRecipe(m, recipeOf(physical, skin, false, true));
  return m;
}

function alike<R>(m: N, f: () => R): R {
  const side = m.side, map = m.map, test = m._alphaTest;
  m.side = THREE.DoubleSide; m.map = null; m._alphaTest = 0;
  try { return f(); } finally { m.side = side; m.map = map; m._alphaTest = test; }
}
const member = (m: N) => m?._ldKind !== undefined && m.side !== THREE.BackSide;

export function joinBuilds(renderer: unknown): boolean {
  const r: N = renderer, O = r?._objects, N_ = r?._nodes;
  if (r?.backend?.isWebGPUBackend !== true || typeof O?.createRenderObject !== 'function' || typeof N_?._createNodeBuilder !== 'function') return false;
  const hook = (proto: N) => {
    const key = proto.getMaterialCacheKey;
    proto.getMaterialCacheKey = function (this: N) { return member(this.material) ? alike(this.material, () => key.call(this)) : key.call(this); };
  };
  const first = O._renderObjects?.values?.().next?.().value;
  if (first) hook(Object.getPrototypeOf(first));
  else {
    const create = O.createRenderObject;
    O.createRenderObject = function (...a: N[]) {
      O.createRenderObject = create;
      const ro = create.apply(this, a);
      hook(Object.getPrototypeOf(ro));
      ro.initialCacheKey = ro.getCacheKey();
      return ro;
    };
  }
  const make = N_._createNodeBuilder;
  N_._createNodeBuilder = function (this: N, ro: N, m: N) {
    const b = make.call(this, ro, m);
    if (member(m)) {
      const run = b.build;
      b.build = function () { const was = m.side; m.side = THREE.DoubleSide; try { return run.call(this); } finally { m.side = was; } };
    }
    return b;
  };
  return true;
}
