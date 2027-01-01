
import type * as THREE from 'three/webgpu';
import { startupFor } from '../startup.ts';
import type { Ctx } from '../types.ts';
import { indoorView } from './indoor-view.ts';


type Any = any;

const SETTLE = 4000, REST = 400, EASE = 10;
const IDLE = 1000;
const PATIENCE = 10000;

const sleep = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));
const afterFrame = () => new Promise<void>((ok) => {
  const t = setTimeout(ok, 200);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { clearTimeout(t); setTimeout(ok, 0); });
});

interface View { state: Any; lights: Any; lamps: Any[]; clip: Any }
interface Want { make: () => THREE.Mesh; may: () => boolean }

const stocks = new WeakMap<object, Stock | null>();

export function stockOf(ctx: Ctx): Stock | null {
  const r: Any = ctx.renderer;
  if (!r || ctx.config?.capture) return null;
  let s = stocks.get(r);
  if (s === undefined) {
    const ok = r.backend?.isWebGPUBackend === true && typeof r._objects?.get === 'function' && typeof r._pipelines?.getForRender === 'function' && typeof r._renderObjects === 'function' &&
      typeof r._getPrecompilationState === 'function' && typeof r._beginPreCompile === 'function' && typeof r._finishPreCompile === 'function' && typeof r._renderLists?.get === 'function';
    stocks.set(r, (s = ok ? new Stock(ctx) : null));
  }
  return s;
}

export class Stock {
  readonly stats = { asked: 0, done: 0, kept: 0, ms: 0, worst: 0 };
  private ctx: Ctx;
  private view: View | null = null;
  private asked = new Set<string>();
  private todo: Want[] = [];
  private kept = new Set<object>();
  private running = false;
  private broken = false;
  private from = 0;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    const r: Any = ctx.renderer, list = r._renderObjects, { scene, camera } = ctx, self = this;
    r._renderObjects = function (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) {
      if (cam === camera && s === scene && pass === null && items.length > 0 && r._currentRenderObjectFunction === r.renderObject && r._handleObjectFunction === r._renderObjectDirect) {
        const was = self.view, clip = items[0].clippingContext, lamps: Any[] = r._renderLists.get(s, cam, r.lighting).lightsArray;
        if (!was || was.state.renderContext !== r._currentRenderContext || was.state.renderTarget !== r._renderTarget || was.state.contextNode !== r.contextNode || was.lights !== lights || was.clip !== clip ||
          was.lamps.length !== lamps.length || was.lamps.some((l, i) => l !== lamps[i])) self.view = { state: r._getPrecompilationState(), lights, lamps: lamps.slice(), clip };
      }
      return list.call(this, items, cam, s, lights, pass);
    };
  }

  has(key: string) { return this.asked.has(key); }

  want(key: string, make: () => THREE.Mesh, may: () => boolean) {
    if (this.broken || this.asked.has(key)) return;
    this.asked.add(key); this.todo.push({ make, may }); this.stats.asked++;
    if (this.running) return;
    this.running = true;
    this.run().catch((e) => { this.broken = true; this.todo = []; console.warn('[seamless] could not compile pipelines ahead', e); }).finally(() => { this.running = false; });
  }

  private async run() {
    const r: Any = this.ctx.renderer;
    while (this.todo.length) {
      const own = indoorView.view?.(r), v = own === undefined ? this.view : own, now = performance.now();
      if (v && !this.from && !startupFor(this.ctx).pending) this.from = now + SETTLE;
      const hurry = indoorView.near?.() === true;
      if (hurry && this.from > now) this.from = now;
      const i = !v || !this.from || now < this.from || this.ctx.state?.paused || r._isDeviceLost ? -1 : this.todo.findIndex((w) => w.may());
      if (i < 0) { await sleep(IDLE); continue; }
      await afterFrame();
      if (r._precompilationState || !this.view || indoorView.view?.(r) === null) { await sleep(REST); continue; }
      const w = this.todo.splice(i, 1)[0], t0 = performance.now(), m = w.make(), flight: Promise<unknown>[] = [], made: Any[] = [];
      try {
        m.updateMatrixWorld(true);
        this.build(r, indoorView.view?.(r) ?? this.view, m, flight, made);
        const took = performance.now() - t0, S = this.stats;
        S.ms += took; S.worst = Math.max(S.worst, took);
        if (flight.length) await Promise.race([Promise.allSettled(flight), sleep(PATIENCE)]);
        S.done++;
        await sleep(indoorView.near?.() ? Math.max(REST / 2, took * 6) : Math.max(REST, took * EASE));
      } finally {
        for (const ro of made) ro.dispose();
        (m.material as THREE.Material).dispose();
        if ((m as THREE.InstancedMesh).isInstancedMesh) (m as THREE.InstancedMesh).dispose();
        m.geometry.dispose();
      }
    }
  }

  private build(r: Any, v: View, m: THREE.Mesh, flight: Promise<unknown>[], made: Any[]) {
    const { state, lights, lamps, clip } = v, lit = lights.getLights().slice();
    lights.setLights(lamps);
    r._beginPreCompile({ ...state, item: null });
    indoorView.noting?.(true, 'authored');
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    try {
      r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, l: Any, group: Any, c: Any, pass: Any) => {
        const ro = r._objects.get(o, mat, s, cam, l, state.renderContext, c, pass);
        made.push(ro);
        ro.drawRange = o.geometry.drawRange; ro.group = group;
        r._nodes.updateBefore(ro);
        r._geometries.updateForRender(ro);
        r._nodes.updateForRender(ro);
        r._bindings.updateForRender(ro);
        const p = r._pipelines.getForRender(ro, flight);
        r._nodes.updateAfter(ro);
        this.keep(p, r._nodes.get(ro).nodeBuilderState);
      };
      r.renderObject(m, this.ctx.scene, this.ctx.camera, m.geometry, m.material, null, lights, clip, null);
    } finally {
      indoorView.noting?.(false);
      r._finishPreCompile();
      lights.setLights(lit);
    }
  }

  private keep(p: Any, st: Any) {
    if (p && !this.kept.has(p)) { this.kept.add(p); p.usedTimes++; p.vertexProgram.usedTimes++; p.fragmentProgram.usedTimes++; this.stats.kept++; }
    if (st && !this.kept.has(st)) { this.kept.add(st); st.usedTimes++; }
  }
}
