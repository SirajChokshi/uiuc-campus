


import type * as THREE from 'three/webgpu';
import { cut, type Any } from './api.ts';
import { printOfCode } from './stall-pipes.ts';
import { building } from './stall-shared.ts';


export interface Offer {
  kind: string;
  make(recipes: string[]): THREE.Mesh[];
  recipe(mesh: THREE.Object3D): string | undefined;
}

export const LEAST_MS = 300;

const offers: Offer[] = [];
export const offerAhead = (o: Offer) => { offers.push(o); };

const supported = (r: Any) => r?.backend?.isWebGPUBackend === true && r._objects?._renderObjects instanceof Set && r._nodes?.nodeBuilderCache instanceof Map
  && ['_getPrecompilationState', '_beginPreCompile', '_finishPreCompile', '_renderObjects', 'renderObject'].every((k) => typeof r[k] === 'function');

export function watchRecipes(renderer: unknown) {
  const r: Any = renderer, seen: { kind: string; recipe: string; t: number; print?: string }[] = ((globalThis as Any).__stallRecipes = []);
  if (!supported(r)) return;
  const N = r._nodes, get = N.getForRender;
  N.getForRender = function (ro: Any) {
    if (ro._sourceMaterial || N.get(ro).nodeBuilderState || N.nodeBuilderCache.has(N.getForRenderCacheKey(ro))) return get.call(this, ro);
    const st = get.call(this, ro);
    for (const o of offers) {
      const recipe = o.recipe(ro.object);
      if (recipe === undefined) continue;
      const code = st?.fragmentShader;
      seen.push({ kind: o.kind, recipe, t: (globalThis as Any).game?.ctx?.time ?? 0, ...(typeof code === 'string' && code && { print: printOfCode(code) }) });
    }
    return st;
  };
}

export class AheadBuilds {
  readonly stats = { offered: 0, built: 0, known: 0, failed: 0, ms: 0 };
  private r: Any;
  private scene: Any;
  private cam: Any;
  private view: { state: Any; lights: Any; lamps: Any[]; clip: Any } | null = null;
  private unhook: (() => void) | null = null;

  constructor(renderer: unknown, scene: THREE.Scene, cam: THREE.Camera) {
    const r: Any = (this.r = renderer);
    this.scene = scene; this.cam = cam;
    if (!supported(r)) return;
    const list = r._renderObjects;
    let on = true;
    const hook = (items: Any[], camera: Any, s: Any, lights: Any, pass: Any = null) => {
      if (on && s === scene && camera === cam && pass === null && !s.overrideMaterial && r._precompilationState == null && r._currentRenderObjectFunction === r.renderObject) {
        this.view = { state: r._getPrecompilationState(), lights, lamps: lights.getLights().slice(), clip: items[0]?.clippingContext ?? r._currentRenderContext.clippingContext ?? null };
      }
      return list.call(r, items, camera, s, lights, pass);
    };
    r._renderObjects = hook;
    this.unhook = () => { on = false; if (r._renderObjects === hook) r._renderObjects = list; };
  }

  run(recipes: Record<string, string[]> | undefined, may: () => boolean) {
    let over!: () => void;
    building.least = new Promise<void>((ok) => { over = ok; });
    return this.all(recipes, may, over).finally(over);
  }

  private async all(recipes: Record<string, string[]> | undefined, may: () => boolean, over: () => void) {
    this.unhook?.(); this.unhook = null;
    const v = this.view, r = this.r;
    this.view = null;
    if (!v || !recipes) return;
    cut.notes.stallBuild = this.stats;
    const todo: THREE.Mesh[] = [];
    for (const o of offers) {
      const list = recipes[o.kind];
      if (Array.isArray(list)) try { todo.push(...o.make(list)); } catch (e) { this.stats.failed++; console.warn('[stall] no stand-ins', e); }
    }
    this.stats.offered = todo.length;
    for (const m of todo) {
      await new Promise((ok) => setTimeout(ok, 0));
      const owed = this.stats.ms < LEAST_MS;
      if (!owed) over();
      if ((!owed && !may()) || r._isDeviceLost) break;
      if (r._precompilationState != null) continue;
      const t0 = performance.now(), lit = v.lights.getLights().slice();
      v.lights.setLights(v.lamps);
      r._beginPreCompile({ ...v.state, item: null });
      try {
        r._nodes.nodeFrame.renderId = ++r.info.calls;
        r._handleObjectFunction = this.one;
        r.renderObject(m, this.scene, this.cam, m.geometry, m.material, null, v.lights, v.clip, null);
      } catch (e) {
        if (this.stats.failed++ === 0) console.warn('[stall] could not build a shader ahead', e);
        break;
      } finally { r._finishPreCompile(); v.lights.setLights(lit); this.stats.ms += Math.round(performance.now() - t0); }
    }
  }

  private one = (o: Any, material: Any, scene: Any, camera: Any, lights: Any, group: Any, clip: Any, pass: Any) => {
    const r = this.r, all: Set<Any> = r._objects._renderObjects, N = r._nodes;
    const n = all.size, ro = r._objects.get(o, material, scene, camera, lights, r._currentRenderContext, clip, pass);
    if (all.size === n) return;
    try {
      const key = N.getForRenderCacheKey(ro);
      if (N.nodeBuilderCache.has(key)) { this.stats.known++; return; }
      ro.drawRange = o.geometry.drawRange; ro.group = group;
      const st = ro.getNodeBuilderState();
      if (N.nodeBuilderCache.get(key) === st) { st.usedTimes++; this.stats.built++; }
    } finally { ro.dispose(); }
  };
}
