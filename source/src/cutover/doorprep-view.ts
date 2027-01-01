import * as THREE from 'three/webgpu';
import type { IndoorView } from '../core/seamless/indoor-view.ts';
import type { Any } from './api.ts';



const same = (a: Any[], b: Any[]) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

export class ViewKeeper {
  private r: Any;
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private env: Any;
  private failed = false;
  learned = 0;

  constructor(r: Any, scene: THREE.Scene, camera: THREE.Camera, env: Any) {
    this.r = r; this.scene = scene; this.camera = camera; this.env = env;
    const list = r._renderObjects, self = this;
    if (typeof list !== 'function' || typeof r._getPrecompilationState !== 'function') return;
    r._renderObjects = function (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
      if (cam === camera && s === scene && pass === null && items.length > 0 && r._precompilationState == null) self.saw(items, lights);
      return list.call(this, items, cam, s, lights, pass);
    };
  }

  private get target() { return this.env.indoor?.rig?.post?.graph?.pass?.renderTarget; }

  private saw(items: Any[], lights: Any) {
    const r = this.r, rig = this.env.indoor, A = rig?.ahead;
    if (!A || r._renderTarget !== this.target || r.lighting !== rig.rig.lighting || this.scene.overrideMaterial) return;
    const was: IndoorView | null = A.view, lamps: Any[] = r._renderLists.get(this.scene, this.camera, r.lighting).lightsArray, clip = items[0].clippingContext;
    if (was && was.state.renderContext === r._currentRenderContext && was.state.contextNode === r.contextNode && was.lights === lights && was.clip === clip && same(was.lamps, lamps)) return;
    if (r._handleObjectFunction !== r._renderObjectDirect && (!was || was.state.renderContext !== r._currentRenderContext)) return;
    A.view = { state: r._getPrecompilationState(), lights, lamps: lamps.slice(), clip };
  }

  get(): IndoorView | null {
    const env = this.env, A = env.indoor?.ahead;
    if (!A) return null;
    if (env.within && !env.envRT && !env.indoor.rig.envRT && !this.r._currentRenderContext && !this.r._precompilationState) {
      try { env.refreshEnv?.(); } catch (e) { console.warn('[doorprep] could not bake the indoor light', e); }
    }
    return A.view ?? this.learn();
  }

  private learn(): IndoorView | null {
    const r = this.r, env = this.env, rig = env.indoor, scene: Any = this.scene, cam = this.camera;
    if (this.failed || !env.within || r._precompilationState || r._currentRenderContext || r._isDeviceLost || typeof r.compileAsync !== 'function') return null;
    const pass = rig.rig.post.graph.pass, g = new THREE.BufferGeometry(), mat = new THREE.MeshBasicMaterial();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    const m = new THREE.Mesh(g, mat);
    m.frustumCulled = false;
    const was = { t: r.getRenderTarget(), mrt: r.getMRT(), c: r.contextNode }, list = r._renderObjects, before = scene.onBeforeRender;
    let got: IndoorView | null = null;
    try {
      pass._setupRenderTarget(r);
      if (!r._textures.has(pass.renderTarget) || !r._textures.get(pass.renderTarget).initialized) pass.setSize(16, 16);
      r.setRenderTarget(pass.renderTarget); r.setMRT(pass._mrt);
      if (pass.contextNode) r.contextNode = pass._getContextNode(r);
      scene.onBeforeRender = () => {};
      r._renderObjects = (items: Any[], c: Any, s: Any, lights: Any) => {
        if (s === scene && items.length && !got) got = { state: r._getPrecompilationState(), lights, lamps: r._renderLists.get(s, c, r.lighting).lightsArray.slice(), clip: items[0].clippingContext };
      };
      void Promise.resolve(r.compileAsync(m, cam, scene)).catch(() => {});
    } catch (e) { console.warn('[doorprep] could not learn the indoor view', e); } finally {
      r._renderObjects = list; scene.onBeforeRender = before;
      r.contextNode = was.c; r.setRenderTarget(was.t); r.setMRT(was.mrt);
      g.dispose(); mat.dispose();
    }
    if (got) { rig.ahead.view = got; this.learned++; } else this.failed = true;
    return got;
  }
}
