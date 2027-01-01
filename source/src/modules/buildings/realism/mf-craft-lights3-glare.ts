import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';

const T: N = TSL;
const { If, float, vec3, dot, max, mix, normalize, saturate, smoothstep, luminance } = T;

const BROAD = 0.3, MOST = 0.06;

const hooked = new WeakSet<object>(), soft = new WeakSet<object>();

function sheen(L: N, C: N): N {
  const n = T.normalView, v = T.positionViewDirection;
  const nh = saturate(dot(n, normalize(L.add(v)))), a2 = BROAD ** 4, q = nh.mul(nh).mul(a2 - 1).add(1);
  const lobe = float(a2 / (8 * Math.PI)).div(q.mul(q));
  const s = vec3(T.specularColorBlended).max(vec3(0.04)).mul(C).mul(lobe).mul(saturate(dot(n, L))).toVar();
  return s.div(luminance(s).div(MOST).add(1));
}

function hook(node: N) {
  if (hooked.has(node) || !node.countNode) return;
  hooked.add(node);
  const setup = node.setup;
  node.setup = function (this: N, b: N) {
    const c = b.context, model = c.lightingModel;
    if (!soft.has(b.material) || !(model instanceof THREE.PhysicalLightingModel)) return setup.call(this, b);
    const glass = smoothstep(0.55, 0.9, T.metalness).mul(smoothstep(0.45, 0.3, T.roughness)).toVar('lampGlass');
    c.lightingModel = {
      direct(input: N, at: N) {
        const out = input.reflectedLight.directSpecular, own = vec3(0).toVar();
        model.direct({ ...input, reflectedLight: { ...input.reflectedLight, directSpecular: own } }, at);
        If(glass.greaterThan(0), () => { own.assign(mix(own, sheen(input.lightDirection, input.lightColor), glass)); });
        out.addAssign(max(own, vec3(0)));
      },
    };
    try { return setup.call(this, b); } finally { c.lightingModel = model; }
  };
}

const attach: N = T.Fn((b: N) => {
  const m = b.material, lights = b.lightsNode;
  if (m?.lights && m.setupMaterialLightings && lights?.getLightNodes && b.renderer?.lighting?.enabled) {
    soft.add(m);
    const had = b.context.materialLightings;
    b.context.materialLightings = had ?? m.setupMaterialLightings(b);
    try { for (const node of lights.getLightNodes(b)) hook(node); } finally { b.context.materialLightings = had; }
  }
  return float(0);
});

export function softenGlare() { attach().toStack(); }
