import type * as THREE from 'three/webgpu';
import { indoorView } from '../../core/seamless/indoor-view.ts';
import type { Ctx } from '../../core/types.ts';


type Any = any;

const SLICE = 150;
const MOST = 4000;
const PATIENCE = 800;

interface View { state: Any; lights: Any; lamps: Any[]; clip: Any }
const views = new WeakMap<object, { last: View | null }>();
const ready = new WeakMap<object, object>();

const attached = (o: THREE.Object3D | null, scene: THREE.Object3D) => { while (o !== null && o !== scene) o = o.parent; return o === scene; };

export function watchView(ctx: Ctx) {
  const r: Any = ctx.renderer;
  if (!r || ctx.config?.capture || views.has(r)) return;
  if (typeof r._objects?.get !== 'function' || typeof r._pipelines?.getForRender !== 'function' || typeof r._renderObjects !== 'function' ||
    typeof r._getPrecompilationState !== 'function' || typeof r._beginPreCompile !== 'function' || typeof r._finishPreCompile !== 'function' || typeof r._renderLists?.get !== 'function') return;
  const held: { last: View | null } = { last: null }, list = r._renderObjects, { scene, camera } = ctx;
  views.set(r, held);
  r._renderObjects = function (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
    if (cam === camera && s === scene && pass === null && items.length > 0 && r._currentRenderObjectFunction === r.renderObject && r._handleObjectFunction === r._renderObjectDirect) {
      const was = held.last, rc = r._currentRenderContext, clip = items[0].clippingContext;
      const lamps: Any[] = r._renderLists.get(s, cam, r.lighting).lightsArray;
      if (!was || was.state.renderContext !== rc || was.state.renderTarget !== r._renderTarget || was.state.contextNode !== r.contextNode || was.lights !== lights || was.clip !== clip ||
        was.lamps.length !== lamps.length || was.lamps.some((l, i) => l !== lamps[i])) held.last = { state: r._getPrecompilationState(), lights, lamps: lamps.slice(), clip };
    }
    return list.call(this, items, cam, s, lights, pass);
  };
}

const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));

export function precompile(ctx: Ctx, root: THREE.Object3D): Promise<void> | undefined {
  const r: Any = ctx.renderer;
  if (!views.get(r)?.last || !attached(root, ctx.scene)) return undefined;
  const todo: THREE.Mesh[] = [];
  root.traverseVisible((o) => {
    const m = o as THREE.InstancedMesh, mat = m.material as THREE.Material;
    if (!m.isMesh || Array.isArray(mat) || !mat?.visible || ready.get(m) === mat || !m.layers.test(ctx.camera.layers) || (m.isInstancedMesh && m.count === 0)) return;
    todo.push(m);
  });
  return todo.length ? run(r, ctx, todo).catch((e) => { views.get(r)!.last = null; console.warn('[interiors] could not prepare shaders ahead', e); }) : undefined;
}

async function run(r: Any, ctx: Ctx, todo: THREE.Mesh[]) {
  const flight: Promise<unknown>[] = [], seen = new Set<string>(), ahead = r.backend.isWebGPUBackend === true ? flight : null;
  let i = 0, spent = 0;
  while (i < todo.length && spent < MOST) {
    const own = indoorView.view?.(r), v = own === undefined ? views.get(r)!.last : own;
    if (!v) break;
    const t0 = performance.now(), { state, lights, lamps, clip } = v, lit = lights.getLights().slice();
    lights.setLights(lamps);
    r._beginPreCompile({ ...state, item: null });
    indoorView.noting?.(true, 'authored');
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    try {
      r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, l: Any, group: Any, c: Any, pass: Any) => {
        const ro = r._objects.get(o, mat, s, cam, l, state.renderContext, c, pass);
        ro.drawRange = o.geometry.drawRange; ro.group = group;
        const kind = `${ro.initialCacheKey}|${mat.side}|${mat.transparent}|${mat.blending}|${mat.blendSrc}|${mat.blendDst}|${mat.depthWrite}|${mat.depthTest}|${mat.colorWrite}|${mat.alphaToCoverage}|${o.matrixWorld.determinant() < 0}`;
        if (seen.has(kind)) return;
        seen.add(kind);
        if (r._bindings.get(ro).initialized && r._pipelines.has(ro)) return;
        r._nodes.updateBefore(ro);
        r._geometries.updateForRender(ro);
        r._nodes.updateForRender(ro);
        r._bindings.updateForRender(ro);
        r._pipelines.getForRender(ro, ahead);
        r._nodes.updateAfter(ro);
      };
      while (i < todo.length) {
        const m = todo[i++], mat = m.material as THREE.Material;
        if (!attached(m, ctx.scene)) continue;
        r.renderObject(m, ctx.scene, ctx.camera, m.geometry, mat, null, lights, clip, null);
        ready.set(m, mat);
        if (performance.now() - t0 > SLICE) break;
      }
    } finally {
      indoorView.noting?.(false);
      r._finishPreCompile();
      lights.setLights(lit);
    }
    spent += performance.now() - t0;
    if (i < todo.length) await pause();
  }
  if (!flight.length) return;
  let t: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([Promise.allSettled(flight), new Promise((ok) => { t = setTimeout(ok, PATIENCE); })]);
  clearTimeout(t);
}
