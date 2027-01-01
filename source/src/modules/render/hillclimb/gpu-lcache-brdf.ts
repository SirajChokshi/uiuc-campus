import * as THREE from 'three/webgpu';
import { T, float, vec3, mix, max, dot, normalize, saturate, type N } from '../tsl.ts';

const proto: N = THREE.PhysicalLightingModel.prototype;
const INV_PI = 1 / Math.PI;
const sq = (x: N): N => x.mul(x);
const pow5 = (x: N): N => { const y = sq(x); return sq(y).mul(x); };

interface Terms { nv: N; a: N; a2: N; E: N; keep: N; f0: N; f90: N; comp: N }
const terms = new WeakMap<object, Terms>();

function scatter(f0: N, f90: N, dfg: N): N {
  const avg = f0.mul(0.952381).add(0.047619);
  return f0.mul(dfg.x).add(f90.mul(dfg.y)).div(avg.mul(dfg.x.add(dfg.y).oneMinus()).oneMinus());
}

function lobe(nh: N, nl: N, nv: N, a: N, a2: N): N {
  const q = nh.mul(nh).mul(a2.sub(1)).add(1);
  return a2.mul(nl).mul(0.5 * INV_PI).div(max(sq(q).mul(mix(nl.mul(nv).mul(2), nl.add(nv), a)), 1e-6));
}

function prepare(model: N) {
  if (model.clearcoat) {
    model.clearcoatRadiance = vec3(0).toVar('clearcoatRadiance');
    model.clearcoatSpecularDirect = vec3(0).toVar('clearcoatSpecularDirect');
    model.clearcoatSpecularIndirect = vec3(0).toVar('clearcoatSpecularIndirect');
  }
  const nv = saturate(dot(T.normalView, T.positionViewDirection)).toVar();
  const dfg = T.DFGLUT({ roughness: T.roughness, dotNV: nv }).toVar();
  const f0 = vec3(T.specularColorBlended).toVar(), f90 = float(T.specularF90).toVar();
  const a = sq(max(T.roughness, 0.045)).toVar();
  const E = scatter(f0, f90, dfg).toVar();
  const diel = scatter(vec3(T.specularColor), f90, dfg);
  const t: Terms = { nv: max(nv, 1e-3).toVar(), a, a2: sq(a).toVar(), E, keep: diel.g.oneMinus().toVar(), f0, f90, comp: f0.g.mul(dfg.x.add(dfg.y).reciprocal().sub(1)).add(1).toVar() };
  terms.set(model, t);
}

function direct(this: N, { lightDirection: L, lightColor: C, reflectedLight: R }: N) {
  const t = terms.get(this)!, n = T.normalView, V = T.positionViewDirection;
  const H = normalize(L.add(V)).toVar(), fr = pow5(saturate(dot(V, H)).oneMinus()).toVar();
  const nl = saturate(dot(n, L)).toVar(), c = vec3(C).toVar();
  const F = mix(t.f0, vec3(t.f90), fr);
  R.directDiffuse.addAssign(c.mul(T.diffuseContribution).mul(nl.mul(mix(T.specularColor.g, t.f90, fr).oneMinus()).mul(INV_PI)));
  R.directSpecular.addAssign(c.mul(F).mul(lobe(saturate(dot(n, H)), nl, t.nv, t.a, t.a2).mul(t.comp)));
  if (this.clearcoat) {
    const m = T.clearcoatNormalView, a = sq(max(T.clearcoatRoughness, 0.045)).toVar();
    this.clearcoatSpecularDirect.addAssign(c.mul(lobe(saturate(dot(m, H)), saturate(dot(m, L)), max(dot(m, V), 1e-3), a, sq(a).toVar()).mul(fr.mul(0.96).add(0.04))));
  }
}

function occlude(this: N, b: N) {
  const t = terms.get(this), c = b.context;
  if (!t) return proto.ambientOcclusion.call(this, b);
  const ao = c.ambientOcclusion;
  const so = saturate(ao.sub(t.nv.add(ao).pow(T.exp2(T.roughness.mul(-16).sub(1))).oneMinus()));
  c.reflectedLight.indirectSpecular.mulAssign(so);
  if (this.clearcoat) this.clearcoatSpecularIndirect.mulAssign(so);
}

function indirect(this: N, b: N) {
  const t = terms.get(this);
  if (!t) return proto.indirect.call(this, b);
  const c = b.context, R = c.reflectedLight, ao = c.ambientOcclusion, alb = T.diffuseContribution;
  const fill = ao.mul(ao.oneMinus().mul(alb).mul(1.2).add(1));
  R.indirectDiffuse.addAssign(c.irradiance.mul(alb).mul(fill).mul(t.keep.mul(INV_PI)));
  R.indirectSpecular.addAssign(c.radiance.mul(t.E));
  if (this.clearcoat) {
    const dfg = T.DFGLUT({ roughness: T.clearcoatRoughness, dotNV: saturate(dot(T.clearcoatNormalView, T.positionViewDirection)) });
    this.clearcoatSpecularIndirect.addAssign(this.clearcoatRadiance.mul(dfg.x.mul(0.04).add(dfg.y)));
  }
  this.ambientOcclusion(b);
}

const under: N = Object.assign(Object.create(proto), {
  lcUnder: true,
  direct(this: N, input: N, b: N) { return terms.has(this) ? direct.call(this, input) : proto.direct.call(this, input, b); },
  indirect,
  ambientOcclusion: occlude,
  start(this: N, b: N) {
    if (pending !== this) return proto.start.call(this, b);
    pending = null;
    prepare(this);
    (THREE.LightingModel.prototype.start as N).call(this, b);
  },
});
let pending: N = null;

export function fits(b: N, model: N): boolean {
  if (model.sheen || model.iridescence || model.anisotropy || model.transmission || model.retroreflection || model.diffuseRoughness) return false;
  if (b.context.indirectDiffuse || b.context.indirectSpecular || Object.hasOwn(model, 'direct')) return false;
  let p = Object.getPrototypeOf(model);
  while (p !== proto && p !== under) {
    if (['indirectDiffuse', 'indirectSpecular', 'ambientOcclusion', 'indirectRadiance'].some((k) => Object.hasOwn(p, k))) return false;
    p = Object.getPrototypeOf(p);
  }
  return true;
}

export function respond(b: N, model: N, start: (b: N) => void) {
  let p = Object.getPrototypeOf(model);
  if (p === proto || p === under) Object.setPrototypeOf(model, under);
  else {
    while (Object.getPrototypeOf(p) !== proto && Object.getPrototypeOf(p) !== under) p = Object.getPrototypeOf(p);
    Object.setPrototypeOf(p, under);
  }
  pending = model;
  try { (start === proto.start ? under.start : start).call(model, b); } finally { pending = null; }
}
