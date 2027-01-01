import * as THREE from 'three/webgpu';
import { T, If, float, vec3, mix, max, saturate, dot, normalize, type N } from '../../tsl.ts';

const INV_PI = 1 / Math.PI;
const { normalView: n, positionViewDirection: v, diffuseContribution: albedo } = T;
const proto: N = THREE.PhysicalLightingModel.prototype;
type Direct = (input: N, b: N) => void;
const beneath = new WeakMap<object, Direct>();
const layered = Object.create(proto, {
  direct: { value(this: N, input: N, b: N) { return (beneath.get(this) ?? proto.direct).call(this, input, b); } },
});

function install(model: N, d: Direct) {
  const own = Object.getPrototypeOf(model);
  if (Object.getPrototypeOf(own) === proto) Object.setPrototypeOf(own, layered);
  beneath.set(model, d);
}

const owners = (model: N) => typeof model?.ownCrown === 'function';

export function isFoliage(b: N, model: N = b.context?.lightingModel): boolean {
  const m = b.material;
  if (!m?.leaf?.isNode || !(model instanceof THREE.PhysicalLightingModel)) return false;
  if (model.direct === proto.direct || Object.hasOwn(model, 'direct') || !Object.hasOwn(Object.getPrototypeOf(model), 'direct')) return false;
  const base = Object.getPrototypeOf(Object.getPrototypeOf(model));
  if (base !== proto && base !== layered) return false;
  if ((model.indirect !== proto.indirect && !owners(model)) || model.indirectDiffuse !== proto.indirectDiffuse || Object.hasOwn(model, 'indirectDiffuse')) return false;
  if (model.clearcoat || model.sheen || model.iridescence || model.anisotropy || model.transmission || model.retroreflection || model.diffuseRoughness) return false;
  return !m.transparent && !m.metalness && !m.metalnessNode && !m.metalnessMap && !m.envNode && !m.envMap && !b.context.indirectDiffuse && !b.context.indirectSpecular;
}

function hemispherical(r: N, nv: N, f0: N, f90: N): N {
  const u = nv.oneMinus(), g = u.mul(u).mul(u).toVar();
  const scale = r.mul(-0.935).add(1.337).add(g.mul(r.mul(1.505).sub(0.921)));
  const bias = g.mul(r.mul(0.759).sub(1.467).mul(r).add(0.742));
  return saturate(f0.mul(scale).add(f90.mul(bias)));
}

const gated = new WeakSet<object>();

function gate(node: N) {
  if (gated.has(node) || (node.type !== 'SpotLightDataNode' && node.type !== 'PointLightDataNode')) return;
  gated.add(node);
  const setup = node.setup;
  node.setup = function (this: N, b: N) {
    const c = b.context, model = c.lightingModel;
    if (!beneath.has(model)) return setup.call(this, b);
    c.lightingModel = { direct: (input: N, at: N) => { If(dot(input.lightColor, vec3(1)).greaterThan(1e-5), () => { model.direct(input, at); }); } };
    try { return setup.call(this, b); } finally { c.lightingModel = model; }
  };
}

export function lightFoliage(b: N, model: N) {
  const c = b.context, R = c.reflectedLight;
  if (owners(model) && model.ownCrown(b)) {
    const matte = T.add(albedo.mul(0.985), 0.008).mul(INV_PI).toVar();
    install(model, ({ lightDirection: L, lightColor: C, reflectedLight: out }) => { out.directDiffuse.addAssign(C.mul(matte).mul(saturate(dot(n, L)))); });
    const nodes: N[] = b.lightsNode.getLightNodes(b);
    nodes.forEach(gate);
    b.lightsNode.setupLights(b, nodes);
    model.indirect(b);
    return;
  }
  const nv = saturate(dot(n, v)).toVar();
  const r = max(T.roughness, 0.4).toVar(), f0 = T.specularColorBlended.g.toVar(), f90 = float(T.specularF90).toVar();
  const E = hemispherical(r, nv, f0, f90).toVar();
  const diffuse = albedo.mul(INV_PI).toVar();
  const a = r.mul(r).toVar(), a2 = a.mul(a).toVar(), open = a.oneMinus().toVar();
  const peak = r.oneMinus().mul(0.3).add(1.01).mul(a2).mul(0.5 * INV_PI).toVar();
  const gv = nv.mul(open).add(a).toVar();
  const lamplit = diffuse.mul(f0.oneMinus()).add(E.mul(INV_PI)).toVar();

  const beneathThis: Direct = ({ lightDirection: L, lightColor: C, reflectedLight: out, lightNode }) => {
    const nl = saturate(dot(n, L)).toVar();
    if (!lightNode?.light?.isSunLight) { out.directDiffuse.addAssign(C.mul(lamplit).mul(nl)); return; }
    const H = normalize(L.add(v)).toVar();
    const nh = saturate(dot(n, H)).toVar(), o = saturate(dot(v, H)).oneMinus().toVar(), o2 = o.mul(o).toVar();
    const F = mix(f0, f90, o2.mul(o2).mul(o)).toVar();
    const q = nh.mul(nh).mul(a2.oneMinus()).oneMinus().toVar();
    const mask = nl.mul(gv).add(nv.mul(nl.mul(open).add(a)));
    const e = vec3(C).mul(nl).toVar();
    out.directDiffuse.addAssign(e.mul(diffuse).mul(F.oneMinus()));
    out.directSpecular.addAssign(e.mul(F.mul(peak).div(max(q.mul(q).mul(mask), 1e-5))));
  };
  install(model, beneathThis);
  const nodes: N[] = b.lightsNode.getLightNodes(b);
  nodes.forEach(gate);
  b.lightsNode.setupLights(b, nodes);

  const ao = c.ambientOcclusion;
  const fill = ao.oneMinus().mul(max(albedo.sub(0.08), 0)).mul(1.6).add(1);
  R.indirectDiffuse.addAssign(c.irradiance.mul(diffuse).mul(fill.mul(ao.mul(E.oneMinus()))));
  R.indirectSpecular.addAssign(c.radiance.mul(E.mul(ao)));
}
