import * as THREE from 'three/webgpu';
import DynamicLightsNode from 'three/addons/tsl/lighting/DynamicLightsNode.js';
import { cut } from '../../cutover/api.ts';
import type { Ctx } from '../../core/types.ts';
import type { Frame, LightState } from './features.ts';
import { buildLights } from './local-lights.ts';
import { packLights } from './portfix-lights.ts';
import type { Preset } from './quality.ts';
import { makeOcclusionU, makeReflectionU } from './screen.ts';
import { T, Fn, float, vec3, vec4, mix, max, min, exp, saturate, uf, u3, type N } from './tsl.ts';



export const SLIM_FEATURES = ['aniso', 'charshade'];

export function slimmed(ctx: Ctx) {
  return cut.ctx === ctx && !!(ctx.renderer as N).backend?.isWebGPUBackend && !(ctx.config.params.get('cutkeep') ?? '').split(',').includes('render');
}

export const slimPreset = (q: Preset): Preset => ({ ...q, cascades: q.cascades.length ? [20, 70] : [], shadowSize: Math.min(q.shadowSize, 1536), envSize: Math.min(q.envSize, 128), envEvery: 10, lamps: 4, ao: null, ssr: null, bloom: 0, msaa: 0 });

export interface Outside {
  sun?(p: N, n: N): N;
  ambient?(b: N, model: N): void;
  effects?(b: N, model: N): void;
  lights?: N;
  solve?(s: LightState): void;
  hidden?: Set<string>;
  draw?(f: Frame): void;
}

export const outside: Outside = {};
export const fog = { color: u3(0.5, 0.6, 0.7), density: uf(0.0004) };

export function installSlimLighting(renderer: THREE.WebGPURenderer, scene: THREE.Scene, sun: THREE.Light) {
  class SlimLights extends DynamicLightsNode {
    override setLights(lights: THREE.Light[]) { give(lights.some((l) => l.userData.envLamp) ? lights.filter((l) => !l.userData.envLamp) : lights); return this; }
    override get hasLights() { return true; }
    override setup(builder: N) {
      builder.context.envInside = float(0);
      builder.context.envKey = vec3(0);
      return super.setup(builder);
    }
    override setupDirectLight(builder: N, lightNode: N, data: N) {
      if (lightNode.light === sun && outside.sun) data = { ...data, lightColor: data.lightColor.mul(outside.sun(T.positionWorld, T.normalWorldGeometry)) };
      super.setupDirectLight(builder, lightNode, data);
    }
    override setupLights(builder: N, nodes: N[]) {
      const model = builder.context.lightingModel;

      if (model instanceof THREE.PhysicalLightingModel) { const R = builder.context.reflectedLight; R.directDiffuse.toStack(); R.directSpecular.toStack(); }
      buildLights(builder, nodes);
      outside.lights?.build(builder);
      super.setupLights(builder, NONE);
      if (outside.ambient && model instanceof THREE.PhysicalLightingModel && !builder.material.userData?.ownLight) outside.ambient(builder, model);
      else if (outside.effects && model && !(model instanceof THREE.PhysicalLightingModel)) outside.effects(builder, model);
    }
  }
  const lighting = new THREE.Lighting() as N, getNode = lighting.getNode.bind(lighting);
  const mine = new SlimLights({ maxPointLights: 8, maxSpotLights: 4, maxDirectionalLights: 2 });
  const give = packLights(mine);
  lighting.getNode = (s: THREE.Scene) => (s === scene ? mine : getNode(s));
  renderer.lighting = lighting;
  cullLikeGame(renderer, scene);
}
const NONE: N[] = [];

const keep = (L: N[], shadow: boolean) => {
  let w = 0;
  for (let i = 0; i < L.length; i++) {
    const it = L[i], o = it.object, g = it.geometry;
    if (o.isInstancedMesh === true && o.count === 0) continue;
    if (shadow ? o.castShadow !== true : g.isInstancedBufferGeometry === true && g.instanceCount === 0) continue;
    L[w++] = it;
  }
  L.length = w;
};

export function cullLikeGame(renderer: THREE.WebGPURenderer, scene: THREE.Scene) {
  const pipe: N = (renderer as N).drawingPipeline;
  if (!pipe || pipe.constructor !== (THREE as N).StandardDrawingPipeline) return;
  const project = pipe.project;
  pipe.project = function (o: N, cam: N, order: N, list: N, clip: N) {
    if (o.parent === scene && outside.hidden?.has(o.name)) return;
    project.call(this, o, cam, order, list, clip);
    if (o !== scene) return;
    const shadow = clip?.shadowPass === true;
    keep(list.opaque, shadow); keep(list.transparent, shadow); keep(list.transparentDoublePass, shadow);
  };
}

export const slimFog = (): N => Fn(() => {
  const d = T.length(T.positionView);
  return vec4(mix(T.output.rgb, fog.color, saturate(exp(d.mul(fog.density).negate()).oneMinus())), T.output.a);
})();

export class Movers {
  readonly u = {
    exposure: uf(1), ao: uf(1), aoPower: uf(1.25), saturation: uf(1), contrast: uf(1.06), calm: uf(0.1),
    shadowTint: u3(0.97, 1, 1.04), highTint: u3(1.03, 1, 0.97), vignette: uf(0.22),
    bloom: uf(0.25), threshold: uf(1.4), lift: uf(0), edgeEase: uf(0),
  };
  readonly reproj: N = T.uniform(new THREE.Matrix4());
  readonly occ = makeOcclusionU();
  readonly refl = makeReflectionU();
  readonly outside = outside;
  readonly fog = fog;
  bloom: N = null;
  replay: N = null;
  readonly graph: { pass: N; raw: N; depth: N; buf: Record<string, N>; u: N };
  readonly target: THREE.RenderTarget;
  private r: N;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private show: THREE.RenderPipeline | null = null;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.r = renderer; this.scene = scene; this.camera = camera;
    const pass = T.pass(scene, camera, { samples: 0, type: THREE.HalfFloatType });
    pass._setupRenderTarget(renderer);
    this.target = pass.renderTarget;
    this.target.texture.generateMipmaps = false;
    this.graph = { pass, raw: pass.getTextureNode('output'), depth: pass.getTextureNode('depth'), buf: {}, u: this.u };
  }

  fit(w: number, h: number) {
    this.graph.pass.setSize(w, h);
    this.r._textures.updateRenderTarget(this.target);
    this.r._textures.get(this.target).depthInitialized = true;
    const be = this.r.backend;
    return { color: be.get(this.target.texture).texture as GPUTexture, depth: be.get(this.target.depthTexture).texture as GPUTexture };
  }

  paint(over: boolean) {
    const r = this.r, was = r.getRenderTarget(), clear = r.autoClear;
    r.setRenderTarget(this.target);
    r.autoClear = !over;
    try { r.render(this.scene, this.camera); } finally { r.autoClear = clear; r.setRenderTarget(was); }
  }

  render() {
    if (!this.show) {
      this.show = new THREE.RenderPipeline(this.r);
      this.show.outputColorTransform = false;
      this.show.outputNode = Fn(() => vec4(saturate(T.sRGBTransferOETF(T.toneMapping(THREE.ACESFilmicToneMapping, 1, min(max(vec3(this.graph.raw.rgb), 0), 64).mul(this.u.exposure)))), float(1)))();
    }
    this.show.render();
  }
}
