
import type * as THREE from 'three/webgpu';
import { closed, unsent } from '../../../core/doorrest-ahead.ts';
import { expect } from '../../../core/reclaim.ts';
import { indoorView } from '../../../core/seamless/indoor-view.ts';
import { floorLights } from '../../../core/seamless/infeat-lights.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Pace, Steps } from './pace.ts';


type Any = any;

interface View { state: Any; lights: Any; lamps: Any[]; clip: Any }

const BYTES = 4 << 20, FLIGHT = 3;

const under = (o: THREE.Object3D | null, root: THREE.Object3D) => { while (o !== null && o !== root) o = o.parent; return o === root; };

const views = new WeakMap<object, MainView>();

export class MainView {
  private r: Any;
  private ctx: Ctx;
  private last: View | null = null;
  private broken = false;
  readonly flight = new Set<Promise<unknown>>();
  readonly stats = { meshes: 0, pipes: 0, ms: 0, worst: 0 };
  lightsFor: ((root: THREE.Object3D, mat: THREE.Material, lights: Any) => Any) | null = null;

  static watch(ctx: Ctx): MainView | null {
    const r: Any = ctx.renderer;
    if (r && views.has(r)) return views.get(r)!;
    if (!r || ctx.config?.capture || r.backend?.isWebGPUBackend !== true) return null;
    if (typeof r._objects?.get !== 'function' || typeof r._pipelines?.getForRender !== 'function' || typeof r._renderObjects !== 'function' ||
      typeof r._getPrecompilationState !== 'function' || typeof r._beginPreCompile !== 'function' || typeof r._finishPreCompile !== 'function' || typeof r._renderLists?.get !== 'function') return null;
    const v = new MainView(ctx);
    views.set(r, v);
    return v;
  }

  private constructor(ctx: Ctx) {
    const r: Any = (this.r = ctx.renderer), list = r._renderObjects, { scene, camera } = ctx, self = this;
    this.ctx = ctx;
    r._renderObjects = function (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
      if (cam === camera && s === scene && pass === null && items.length > 0 && r._currentRenderObjectFunction === r.renderObject && r._handleObjectFunction === r._renderObjectDirect) {
        const was = self.last, rc = r._currentRenderContext, clip = items[0].clippingContext;
        const lamps: Any[] = r._renderLists.get(s, cam, r.lighting).lightsArray;
        if (!was || was.state.renderContext !== rc || was.state.renderTarget !== r._renderTarget || was.state.contextNode !== r.contextNode || was.lights !== lights || was.clip !== clip ||
          was.lamps.length !== lamps.length || was.lamps.some((l, i) => l !== lamps[i])) self.last = { state: r._getPrecompilationState(), lights, lamps: lamps.slice(), clip };
      }
      return list.call(this, items, cam, s, lights, pass);
    };
  }

  private get view(): View | null { const v = indoorView.view?.(this.r); return v === undefined ? this.last : v; }

  get ready() { return !!this.view && !this.broken && !this.r._isDeviceLost; }

  slice(steps: Steps, budget: number): boolean {
    const r = this.r, v = this.view!;
    if (this.broken) return true;
    if (!v || r._isDeviceLost || r._precompilationState) return false;
    const t0 = performance.now(), sent = r.info.memory?.total ?? 0, lit = v.lights.getLights().slice();
    let over = false;
    this.now = v; this.turn++;
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    indoorView.noting?.(true, 'generated');
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    try {
      do over = !!steps.next().done;
      while (!over && performance.now() - t0 < budget && this.flight.size < FLIGHT && (r.info.memory?.total ?? 0) - sent < BYTES);
    } catch (e) {
      this.broken = over = true;
      console.warn('[interiors] could not prepare shaders ahead', e);
    } finally {
      indoorView.noting?.(false);
      r._finishPreCompile();
      v.lights.setLights(lit);
    }
    const took = performance.now() - t0;
    this.stats.ms += took; this.stats.worst = Math.max(this.stats.worst, took);
    return over;
  }
  get full() { return this.flight.size >= FLIGHT; }
  private now!: View;
  private turn = 0;

  *prepare(root: THREE.Object3D, list: Iterable<THREE.Mesh>, only?: Set<string>): Steps {
    const r = this.r, { scene, camera } = this.ctx;
    for (const m of list) {
      if (!under(m, root) || !m.geometry?.attributes.position || !m.layers.test(camera.layers)) continue;
      const draws: [THREE.Material, Any][] = Array.isArray(m.material) ? m.geometry.groups.map((g) => [(m.material as THREE.Material[])[g.materialIndex ?? 0], g]) : [[m.material, null]];
      for (const [mat, group] of draws) {
        if (!mat?.visible) continue;
        const v = this.now, passes: { side: THREE.Side; pass: Any }[] = [];
        r._handleObjectFunction = (_o: Any, x: Any, _s: Any, _c: Any, _l: Any, _g: Any, _cl: Any, pass: Any) => { passes.push({ side: x.side, pass }); };
        r.renderObject(m, scene, camera, m.geometry, mat, group, v.lights, v.clip, null);
        for (const { side, pass } of passes) yield* this.one(root, m, mat, group, v, side, pass, only);
      }
      this.stats.meshes++;
    }
  }

  private *one(root: THREE.Object3D, m: THREE.Mesh, mat: THREE.Material, group: Any, v: View, side: THREE.Side, pass: Any, only?: Set<string>): Steps {
    const r = this.r, { scene, camera } = this.ctx, x = mat as Any;
    const sided = <T>(f: () => T): T => { const was = mat.side; mat.side = side; try { return f(); } finally { mat.side = was; } };
    const lights = floorLights.of?.(r, v.lights, root, mat) ?? v.lights;
    const ro = sided(() => r._objects.get(m, mat, scene, camera, lights, v.state.renderContext, v.clip, pass));
    if (r._bindings.get(ro).initialized && r._pipelines.has(ro)) return;
    if (only) {
      const kind = `${ro.initialCacheKey}|${side}|${x.transparent}|${x.blending}|${x.blendSrc}|${x.blendDst}|${x.depthWrite}|${x.depthTest}|${x.colorWrite}|${x.alphaToCoverage}|${m.matrixWorld.determinant() < 0}`;
      if (only.has(kind)) return;
      only.add(kind);
    }
    const alive = () => under(m, root) && (m.material === mat || (Array.isArray(m.material) && m.material.includes(mat))) && (r._objects._renderObjects?.has(ro) ?? true);
    ro.drawRange = m.geometry.drawRange; ro.group = group;
    sided(() => r._nodes.updateBefore(ro));
    yield;
    if (!alive()) return;
    const T = r._textures, turn = this.turn;
    const send = sided(() => { r._geometries.updateForRender(ro); r._nodes.updateForRender(ro); return unsent(T, ro); });
    yield;
    if (!alive()) return;
    for (const t of send) {
      if (T.has(t) || closed(t)) continue;
      T.updateTexture(t);
      yield;
      if (!alive()) return;
    }
    const list: Promise<unknown>[] = [];
    sided(() => {
      r._nodes.updateBefore(ro);
      if (turn !== this.turn) r._nodes.updateForRender(ro);
      r._bindings.updateForRender(ro);
      r._pipelines.getForRender(ro, list);
      r._nodes.updateAfter(ro);
    });
    for (const q of list) {
      this.stats.pipes++;
      const f: Promise<unknown> = Promise.resolve(q).catch(() => {}).finally(() => this.flight.delete(f));
      this.flight.add(f);
    }
    yield;
  }
}

export class Foredrawn {
  private view: MainView;
  private root: THREE.Object3D;
  private pace: Pace;
  private queue: THREE.Mesh[] = [];
  private seen = new WeakSet<object>();
  private only = new Set<string>();
  private running = false;
  left = 0;

  constructor(view: MainView, root: THREE.Object3D, pace: Pace) {
    this.view = view; this.root = root; this.pace = pace;
    expect(root);
  }

  add(list: THREE.Mesh[]) {
    for (const m of list) if (!this.seen.has(m)) { this.seen.add(m); this.queue.push(m); this.left++; }
    if (!this.running && this.queue.length) void this.run();
  }

  private *all(): Steps {
    while (this.queue.length) {
      yield* this.view.prepare(this.root, this.queue.splice(0, 1), this.only);
      this.left--;
    }
  }

  private async run() {
    this.running = true;
    const steps = this.all();
    for (;;) {
      await this.pace.turn();
      if (this.view.full) continue;
      const t = performance.now(), done = this.view.slice(steps, this.pace.budget);
      this.pace.spent(performance.now() - t);
      if (done) break;
    }
    this.running = false;
    this.left = 0;
  }
}
