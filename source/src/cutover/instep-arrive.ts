import * as THREE from 'three/webgpu';
import { outlook } from '../core/outlook.ts';
import { portalsFor } from '../core/portals.ts';
import { indoorView, latecomers, type IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';




const SLICE = 30, BYTES = 40 << 20, MOST = 1000;
const PATIENCE = 600;
const WIDER = 1.22;
const IDLE = 100;

const hooks: typeof indoorView & { arrive?: () => Promise<void> | undefined } = indoorView;

interface Item { o: Any; mat: Any; group: Any; clip: Any }

const within = (p: Promise<unknown>, ms: number) => {
  let t: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p.catch(() => {}), new Promise<void>((ok) => { t = setTimeout(ok, Math.max(0, ms)); })]).finally(() => clearTimeout(t));
};
const attached = (o: THREE.Object3D | null, scene: THREE.Object3D) => { while (o !== null && o !== scene) o = o.parent; return o === scene; };

const can = (r: Any) => r?.backend?.isWebGPUBackend === true && typeof r.backend.device?.queue?.onSubmittedWorkDone === 'function' &&
  [r._objects?.get, r._pipelines?.getForRender, r._beginPreCompile, r._finishPreCompile, r._renderLists?.get, r._nodes?.updateBefore, r.drawingPipeline?.project, r.drawingPipeline?.begin].every((f) => typeof f === 'function');

export class Arrival {
  readonly stats = { arrivals: 0, setUp: 0, setUpMB: 0, setUpMs: 0, slices: 0, held: 0 };
  private ctx: Ctx;
  private env: Any;
  private r: Any;
  private busy = false;
  private broken = false;
  private waiting: (() => void)[] = [];
  private spread: boolean;
  private away: () => boolean;

  static of(ctx: Ctx, env: Any, spread: boolean, away: () => boolean) {
    return typeof hooks.arrive === 'function' && typeof env.render === 'function' && can(ctx.renderer) ? new Arrival(ctx, env, spread, away) : null;
  }

  private constructor(ctx: Ctx, env: Any, spread: boolean, away: () => boolean) {
    this.ctx = ctx; this.env = env; this.r = ctx.renderer; this.spread = spread; this.away = away;
    const render = env.render, arrive = hooks.arrive!, self = this, door = portalsFor(ctx).state;
    env.render = function () {
      if (self.busy && env.within && door.crossing) { self.stats.held++; return; }
      return render.call(env);
    };
    hooks.arrive = () => {
      const P = env.ahead;
      if (this.busy || !env.within || !P || P.drawn || this.away()) return arrive();
      const job = this.spread && !this.broken && this.ctx.services.interiors?.inside ? this.prepare() : null;
      const all = job ? job.then(() => arrive()) : arrive();
      if (!all) return undefined;
      this.busy = true;
      return all.catch(() => {}).finally(() => { this.busy = false; });
    };
  }

  tick() { if (this.waiting.length) for (const f of this.waiting.splice(0)) f(); }

  private frame() {
    return new Promise<void>((ok) => {
      const t = setTimeout(ok, IDLE);
      this.waiting.push(() => { clearTimeout(t); ok(); });
    });
  }

  private get live() { return !!this.env.within && !!portalsFor(this.ctx).state.crossing && !this.r._isDeviceLost && !this.away(); }

  private async prepare() {
    const t0 = performance.now(), r = this.r, S = this.stats, q = r.backend.device.queue;
    const mem = () => r.info.memory?.total ?? 0, m0 = mem();
    try {
      const v = indoorView.view?.(r);
      if (!v || r._precompilationState) return;
      S.arrivals++;
      const items = this.gather(v), flight: Promise<unknown>[] = [], kind = this.ctx.services.interiors?.floor?.group?.name?.startsWith('interior:') ? 'generated' : 'authored';
      let i = 0, sent = 0;
      if (performance.now() - t0 > SLICE / 2) await this.frame();
      while (i < items.length && this.live && performance.now() - t0 < MOST) {
        if (r._precompilationState) { await this.frame(); continue; }
        const a = performance.now(), from = mem();
        this.inside(v, () => {
          indoorView.noting?.(true, kind);
          try {
            r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, l: Any, group: Any, c: Any, pass: Any) => {
              const ro = r._objects.get(o, mat, s, cam, l, v.state.renderContext, c, pass);
              if (r._bindings.get(ro).initialized && r._pipelines.has(ro)) return;
              ro.drawRange = o.geometry.drawRange; ro.group = group;
              r._nodes.updateBefore(ro);
              r._geometries.updateForRender(ro);
              r._nodes.updateForRender(ro);
              r._bindings.updateForRender(ro);
              r._pipelines.getForRender(ro, flight);
              r._nodes.updateAfter(ro);
              S.setUp++;
            };
            while (i < items.length && performance.now() - a < SLICE && mem() - from < BYTES) {
              const { o, mat, group, clip } = items[i++];
              if (!attached(o, this.ctx.scene) || !o.geometry || (o.material !== mat && !(Array.isArray(o.material) && o.material.includes(mat)))) continue;
              r.renderObject(o, this.ctx.scene, this.ctx.camera, o.geometry, mat, group, v.lights, clip, null);
            }
          } finally { indoorView.noting?.(false); }
        });
        sent += Math.max(0, mem() - from);
        S.slices++;
        if (i === items.length) break;
        if (sent > BYTES) { sent = 0; await within(q.onSubmittedWorkDone(), PATIENCE); } else await this.frame();
      }
      if (sent > 0) await within(q.onSubmittedWorkDone(), PATIENCE);
      S.setUpMB += Math.round(Math.max(0, mem() - m0) / 1048576);
      if (flight.length) await within(Promise.allSettled(flight), PATIENCE);
    } catch (e) {
      this.broken = true;
      console.warn('[instep] could not prepare the arrival', e);
    }
    S.setUpMs += Math.round(performance.now() - t0);
  }

  private inside(v: IndoorView, f: () => void) {
    const r = this.r, lit = v.lights.getLights().slice();
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    try { f(); } finally { r._finishPreCompile(); v.lights.setLights(lit); }
  }

  private gather(v: IndoorView): Item[] {
    const r = this.r, { scene } = this.ctx, cam = this.ctx.camera as THREE.PerspectiveCamera, G: Any = globalThis;
    const sight = G.__inlight?.sight, C = G.__compose, fov = cam.fov, out: Item[] = [];
    const rc = v.state.renderContext, pipe = r.drawingPipeline;
    try {
      cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov) / 2) * WIDER));
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      scene.updateMatrixWorld();
      const culls = typeof sight?.look === 'function' && typeof sight.filter === 'function' && typeof sight.end === 'function';
      if (culls) {
        const O = sight.walls?.occ, W = O?.enclosed, root = W?.root;
        if (root?.name?.startsWith('interior:') && O.raised instanceof WeakSet && !O.raised.has(root) && typeof W.work === 'function') { O.raised.add(root); if (W.enabled) W.work(true); }
        sight.look(typeof this.env.groundY === 'function' ? this.env.groundY() : 0);
        sight.apart = !!C?.on && typeof C.hdr === 'function' && !outlook.parked && !this.ctx.services.player?.vehicle;
      }
      r._beginPreCompile({ ...v.state, item: null });
      try {
        scene.onBeforeRender(r, scene, cam, v.state.renderTarget, null as Any, null as Any);
        pipe.begin(cam, rc);
        const L = r._renderLists.get(scene, cam, r.lighting);
        pipe.beginRenderList(L);
        pipe.project(scene, cam, 0, L, rc.clippingContext ?? v.clip);
        pipe.finishRenderList(L);
        for (const list of [L.opaque, L.transparent] as Any[][]) {
          if (culls && (sight.on || sight.walled)) sight.filter(list);
          for (const it of list) {
            const o = it.object;
            if (!o.isMesh || !o.geometry?.attributes.position || !it.material || latecomers.held?.(o)) continue;
            out.push({ o, mat: it.material, group: it.group, clip: it.clippingContext });
          }
        }
      } finally { r._finishPreCompile(); }
    } finally {
      if (sight) { sight.apart = false; sight.end?.(); }
      cam.fov = fov; cam.updateProjectionMatrix();
    }
    return out;
  }
}
