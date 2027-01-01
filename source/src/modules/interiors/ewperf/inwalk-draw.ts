import * as THREE from 'three/webgpu';
import { Enclosure } from '../../../core/enclosure.ts';
import { Enclosed, gather } from '../../../core/enclosure-view.ts';
import { pacingOf } from '../../../core/pipelines.ts';
import { rankOf } from '../../../core/prepare-ahead.ts';
import { raiseWalls } from '../../../core/seamless/outlook-arrival.ts';
import type { Ctx } from '../../../core/types.ts';
import { shellOf } from '../hillclimb/scinside.ts';
import { MainView } from '../seamless/draw.ts';
import type { Slicer } from './inslice-pace.ts';
import { wallsApart } from './inwalk-engine.ts';


type Any = any;

export function drawWhole(renderer: object | undefined, root: THREE.Object3D, only?: (m: THREE.Mesh) => boolean) {
  const pace = renderer && pacingOf(renderer);
  if (typeof pace?.pass !== 'function') return;
  root.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (!only || only(m))) pace.pass(m); });
}

interface View { state: Any; lights: Any; lamps: Any[]; clip: Any }
const views = new WeakMap<object, GlAhead>();

export class GlAhead {
  private r: Any; private ctx: Ctx; private last: View | null = null; private broken = false;

  static watch(ctx: Ctx): GlAhead | null {
    const r: Any = ctx.renderer;
    if (!r || ctx.config?.capture || r.backend?.isWebGLBackend !== true) return null;
    let v = views.get(r);
    if (v) return v;
    if (typeof r._objects?.get !== 'function' || typeof r._pipelines?.getForRender !== 'function' || typeof r._renderObjects !== 'function' ||
      typeof r._getPrecompilationState !== 'function' || typeof r._beginPreCompile !== 'function' || typeof r._finishPreCompile !== 'function' || typeof r._renderLists?.get !== 'function') return null;
    views.set(r, (v = new GlAhead(ctx)));
    return v;
  }

  private constructor(ctx: Ctx) {
    const r: Any = (this.r = ctx.renderer), list = r._renderObjects, { scene, camera } = ctx, self = this;
    this.ctx = ctx;
    r._renderObjects = function (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
      if (cam === camera && s === scene && pass === null && items.length > 0 && r._currentRenderObjectFunction === r.renderObject && r._handleObjectFunction === r._renderObjectDirect) {
        const was = self.last, rc = r._currentRenderContext, clip = items[0].clippingContext, lamps: Any[] = r._renderLists.get(s, cam, r.lighting).lightsArray;
        if (!was || was.state.renderContext !== rc || was.state.renderTarget !== r._renderTarget || was.state.contextNode !== r.contextNode || was.lights !== lights || was.clip !== clip ||
          was.lamps.length !== lamps.length || was.lamps.some((l, i) => l !== lamps[i])) self.last = { state: r._getPrecompilationState(), lights, lamps: lamps.slice(), clip };
      }
      return list.call(this, items, cam, s, lights, pass);
    };
  }

  get ready() { return !!this.last && !this.broken; }

  some(list: THREE.Mesh[], at: number, budget: number): number {
    const r = this.r, v = this.last, { scene, camera } = this.ctx;
    if (this.broken) return list.length;
    if (!v || r._precompilationState) return at;
    const t0 = performance.now(), lit = v.lights.getLights().slice();
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    try {
      r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, l: Any, group: Any, c: Any, pass: Any) => {
        const ro = r._objects.get(o, mat, s, cam, l, v.state.renderContext, c, pass);
        if (r._bindings.get(ro).initialized && r._pipelines.has(ro)) return;
        ro.drawRange = o.geometry.drawRange; ro.group = group;
        r._nodes.updateBefore(ro);
        r._geometries.updateForRender(ro);
        r._nodes.updateForRender(ro);
        r._bindings.updateForRender(ro);
        r._pipelines.getForRender(ro, null);
        r._nodes.updateAfter(ro);
      };
      while (at < list.length) {
        const m = list[at++], mat = m.material as THREE.Material;
        if (Array.isArray(mat) || !mat?.visible || !m.layers.test(camera.layers)) continue;
        r.renderObject(m, scene, camera, m.geometry, mat, null, v.lights, v.clip, null);
        if (performance.now() - t0 > budget) break;
      }
    } catch (e) {
      this.broken = true; at = list.length;
      console.warn('[inwalk] could not prepare shaders ahead', e);
    } finally {
      r._finishPreCompile();
      v.lights.setLights(lit);
    }
    return at;
  }
}

export const isFurniture = (m: THREE.Object3D) => (m as THREE.InstancedMesh).isInstancedMesh === true && m.parent?.name === 'furniture-models';

export class Prep {
  private ctx: Ctx;
  private seen = new WeakMap<object, [unknown, unknown]>();
  private eye = new THREE.Vector3(); private look = new THREE.Vector3();
  left = 0; all = 0;
  vital = 0;
  constructor(ctx: Ctx) { this.ctx = ctx; }
  aim(at: [number, number], y: number, to: [number, number]) { this.eye.set(at[0], y + 1.7, at[1]); this.look.set(to[0] - at[0], 0, to[1] - at[1]).normalize(); }

  has(m: THREE.Mesh) { const q = this.seen.get(m); return !!q && q[0] === m.geometry && q[1] === m.material; }
  private mark(m: THREE.Mesh) { this.seen.set(m, [m.geometry, m.material]); }
  get works() { return !!(MainView.watch(this.ctx) ?? GlAhead.watch(this.ctx))?.ready; }

  async run(root: THREE.Object3D, S: Slicer, most: () => number, stop: () => boolean = () => false) {
    const view = MainView.watch(this.ctx), gl = view ? null : GlAhead.watch(this.ctx), any = view ?? gl;
    if (!any?.ready) return;
    root.updateMatrixWorld(true);
    const list: [THREE.Mesh, number][] = [];
    root.traverseVisible((o) => { const m = o as THREE.InstancedMesh; if (m.isMesh && !this.has(m) && !(m.isInstancedMesh && m.count === 0)) list.push([m, rankOf(m, this.eye, this.look) + (isFurniture(m) ? 20 : 0)]); });
    if (!list.length) return;
    list.sort((a, b) => a[1] - b[1]);
    const kinds = new Set<unknown>(), one: THREE.Mesh[] = [], more: THREE.Mesh[] = [];
    for (const [m] of list) { (kinds.has(m.material) ? more : one).push(m); kinds.add(m.material); }
    const order = [...one.filter((m) => m.parent === root), ...one.filter((m) => m.parent !== root), ...more], t0 = performance.now();
    this.left = this.all = order.length;
    this.vital = one.filter((m) => m.parent === root).length;
    let at = 0;
    const self = this;
    function* each() { for (const m of order) { yield* view!.prepare(root, [m]); self.mark(m); self.left--; if (self.vital > 0) self.vital--; } }
    const steps = view ? each() : null;
    for (let over = false; !over || view?.flight.size;) {
      if (stop() || performance.now() - t0 > most()) break;
      await S.next();
      if (S.dropped || stop()) break;
      if (over || view?.full) continue;
      if (steps) over = S.run(() => view!.slice(steps, S.budget));
      else {
        const from = at;
        at = S.run(() => gl!.some(order, at, S.budget));
        for (let i = from; i < at; i++) this.mark(order[i]);
        this.left = order.length - at; this.vital = 0;
        over = at >= order.length;
      }
    }
    this.left = this.all = this.vital = 0;
  }
}

type Host = { root: THREE.Object3D | null; kept?: WeakMap<THREE.Object3D, { key: string; view: Enclosure }[]> };

export class Walls {
  private host: Host | null;
  private root: THREE.Object3D | null = null;
  constructor(renderer: unknown) {
    const e = (renderer as { drawingPipeline?: { occlusion?: { enclosed?: unknown } } } | undefined)?.drawingPipeline?.occlusion?.enclosed ?? wallsApart();
    this.host = e instanceof Enclosed && (e as unknown as Host).kept instanceof WeakMap ? (e as unknown as Host) : null;
  }
  *gather(root: THREE.Object3D): Generator<void, void> {
    if (!this.host) return;
    const shell = yield* gather(root, shellOf(root));
    this.host.kept!.set(root, [{ key: '', view: new Enclosure(shell) }]);
    this.root = root;
  }
  raise() { if (this.root && this.host?.root === this.root) raiseWalls(); }
}

const QUIET = 4;

export function quiet(renderer: object | undefined) {
  const p = renderer && (pacingOf(renderer) as unknown as { frames: number; wait?: (ro: unknown) => boolean } | undefined);
  if (!p || typeof p.wait !== 'function' || Object.hasOwn(p, 'wait')) return;
  const wait = p.wait, until = p.frames + QUIET;
  p.wait = function (ro) {
    if (p.frames <= until) return true;
    delete p.wait;
    return wait.call(p, ro);
  };
}
