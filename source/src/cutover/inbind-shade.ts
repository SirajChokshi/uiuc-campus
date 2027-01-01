import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { deepen } from './inbind-depth.ts';


export interface ShadeView { state: Any; camera: Any; lights: Any; lamps: Any[]; clip: Any; override: Any }

export function shadeOf(r: Any, scene: THREE.Scene, camera: THREE.Camera, g: Any): ShadeView | null {
  const cs = g?.sun?.cascades, node = cs?.shadowNode, U: Any = (THREE as Any).RendererUtils;
  if (!r.shadowMap?.enabled || !cs?.cams?.length || typeof node?.getShadowMaterial !== 'function' || typeof node.setupRenderTarget !== 'function' || typeof U?.resetRendererAndSceneState !== 'function' || typeof r.compileAsync !== 'function') return null;
  const cam = cs.cams[0], geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
  m.frustumCulled = false; m.castShadow = true;
  const was = U.resetRendererAndSceneState(r, scene, {}), lit = r.lighting, list = r._renderObjects, own = Object.hasOwn(r, '_renderObjects'), mask = cam.layers.mask;
  let view: ShadeView | null = null, small: Any = null;
  try {
    const like = node.shadowMap ?? cs.soft?.map?.shadowMap ?? node.setupRenderTarget(cs, { renderer: r, createRenderTarget: (w: number, h: number, o: Any) => new THREE.RenderTarget(w, h, o) }).shadowMap;
    small = new (THREE.RenderTarget as Any)(16, 16, { count: like.textures.length, samples: like.samples, depthBuffer: like.depthBuffer, stencilBuffer: like.stencilBuffer });
    if (like.textures[0]) { small.texture.format = like.textures[0].format; small.texture.type = like.textures[0].type; }
    if (like.depthTexture) { const d: Any = new THREE.DepthTexture(16, 16, like.depthTexture.type); d.format = like.depthTexture.format; small.depthTexture = d; }
    if ((cs.camera.layers.mask & 0xfffffffe) === 0) cam.layers.mask = camera.layers.mask;
    const override = (scene.overrideMaterial = node.getShadowMaterial());
    r.lighting = g.lighting;
    r.setRenderTarget(small);
    r._renderObjects = (items: Any[], c: Any, s: Any, lights: Any) => {
      if (view || s !== scene || !items.length) return;
      const state = r._getPrecompilationState();
      deepen(state.renderContext, small);
      view = { state, camera: c, lights, lamps: lights.getLights().slice(), clip: items[0].clippingContext ?? state.renderContext.clippingContext ?? null, override };
    };
    void Promise.resolve(r.compileAsync(m, cam, scene)).catch(() => {});
  } catch (e) {
    console.warn('[inbind] no shadow pass for homes', e);
  } finally {
    if (own) r._renderObjects = list; else delete r._renderObjects;
    r.lighting = lit; cam.layers.mask = mask;
    U.restoreRendererAndSceneState(r, scene, was);
    geo.dispose(); (m.material as THREE.Material).dispose();
  }
  return view;
}
