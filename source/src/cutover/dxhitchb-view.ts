import type * as THREE from 'three/webgpu';
import type { IndoorView } from '../core/seamless/indoor-view.ts';
import type { Any } from './api.ts';
import { doorExt } from './door-ext.ts';
import { learn, outdoors } from './exitwarm-build.ts';

const same = (a: Any[], b: Any[]) => { if (a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false; return true; };

export class Seen {
  private r: Any;
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private env: Any;
  private view: IndoorView | null = null;
  private failed = false;
  private door: Any = null;
  private roots: Any[] = [];
  readonly drawn = new WeakMap<object, object>();
  readonly housed = new WeakMap<object, object>();

  constructor(r: Any, scene: THREE.Scene, camera: THREE.Camera, env: Any) {
    this.r = r; this.scene = scene; this.camera = camera; this.env = env;
    const list = r._renderObjects, self = this;
    r._renderObjects = function (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
      if (cam === camera && s === scene && pass === null && items.length > 0 && r._precompilationState == null && !s.overrideMaterial) self.saw(items, lights);
      return list.call(this, items, cam, s, lights, pass);
    };
  }

  private saw(items: Any[], lights: Any) {
    const r = this.r, env = this.env, t = r._renderTarget;
    if (t === env.movers.target) {
      const was = this.view, lamps: Any[] = r._renderLists.get(this.scene, this.camera, r.lighting).lightsArray, clip = items[0].clippingContext ?? null;
      if (!was || was.state.renderContext !== r._currentRenderContext || was.state.contextNode !== r.contextNode || was.lights !== lights || was.clip !== clip || !same(was.lamps, lamps)) {
        this.view = { state: r._getPrecompilationState(), lights, lamps: lamps.slice(), clip };
      }
      for (let i = 0; i < items.length; i++) this.drawn.set(items[i].object, items[i].object.material);
    } else if (env.within && t === env.indoor?.rig?.post?.graph?.pass?.renderTarget) {
      for (let i = 0; i < items.length; i++) this.housed.set(items[i].object, items[i].object.material);
    }
  }

  outdoor(): IndoorView | null {
    if (this.view || this.failed) return this.view;
    this.view = outdoors({ scene: this.scene, renderer: this.r }, this.env, () => learn(this.r, this.scene, this.camera, this.env.movers.target));
    this.failed = !this.view;
    return this.view;
  }

  follow() {
    const V = doorExt.core?.views;
    if (!V?.shown?.live || !V.roots?.length) return;
    this.door = V.shown;
    this.roots = V.roots;
  }

  forget() { this.door = null; this.roots = []; }

  get eye() { const v = doorExt.core?.views?.shown; return v?.live ? v.eye as string : ''; }
  get known() { return !!this.door; }

  sides<T>(f: (side: (root: Any) => string, door: Any, roots: Any[]) => T): T {
    const V = doorExt.core?.views, live = !!V?.shown?.live;
    const view = live ? V.shown : this.door, roots = live ? V.roots : this.roots;
    if (!V || !view) return f(() => 'outside', null, []);
    const was = V.now, held = V.roots;
    if (!live) { V.now = view; V.roots = roots; }
    try {
      return f((root) => {
        try { return V.sideOf(root); } catch { return 'outside'; }
      }, view, roots);
    } finally { if (!live) { V.now = was; V.roots = held; } }
  }
}
