import type * as THREE from 'three/webgpu';
import { indoorView, type IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';


const can = (r: Any) => r?.backend?.isWebGPUBackend === true &&
  [r._objects?.get, r._pipelines?.getForRender, r._pipelines?.get, r.backend?.get, r._beginPreCompile, r._finishPreCompile, r._nodes?.updateBefore, r._geometries?.updateForRender, r._bindings?.updateForRender].every((f) => typeof f === 'function');

export class Prepared {
  readonly stats = { state: 'none' as 'none' | 'building' | 'ready' | 'failed', ms: 0, builds: 0 };
  private r: Any;
  private ctx: Ctx;
  private env: Any;
  private pipe: Any = null;
  private able: boolean;

  constructor(ctx: Ctx, env: Any) { this.ctx = ctx; this.env = env; this.r = ctx.renderer; this.able = !ctx.config.capture && can(this.r); }

  get usable() { return this.able; }

  private view(): IndoorView | null {
    const own = this.env.indoor?.ahead?.view;
    if (own) return own;
    return this.env.within ? indoorView.view?.(this.r) ?? null : null;
  }

  get ready() {
    const S = this.stats;
    if (!this.able || S.state === 'ready' || S.state === 'failed') return true;
    if (!this.pipe) return false;
    const d = this.r.backend.get(this.pipe);
    if (d?.pipeline) S.state = 'ready'; else if (d?.error) S.state = 'failed'; else return false;
    return true;
  }

  prepare(m: THREE.Mesh): Promise<void> | undefined {
    const r = this.r;
    if (!this.able || this.stats.state !== 'none' || r._precompilationState || r._isDeviceLost) return undefined;
    const v = this.view();
    if (!v?.state || !v.lights) return undefined;
    const t0 = performance.now(), flight: Promise<unknown>[] = [], lit = v.lights.getLights().slice();
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    r._nodes.nodeFrame.renderId = ++r.info.calls;
    indoorView.noting?.(true);
    try {
      r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, l: Any, group: Any, c: Any, pass: Any) => {
        const ro = r._objects.get(o, mat, s, cam, l, v.state.renderContext, c, pass);
        if (!(r._bindings.get(ro).initialized && r._pipelines.has(ro))) {
          ro.drawRange = o.geometry.drawRange; ro.group = group;
          r._nodes.updateBefore(ro);
          r._geometries.updateForRender(ro);
          r._nodes.updateForRender(ro);
          r._bindings.updateForRender(ro);
          r._pipelines.getForRender(ro, flight);
          r._nodes.updateAfter(ro);
          this.stats.builds++;
        }
        this.pipe = r._pipelines.get(ro).pipeline ?? null;
      };
      r.renderObject(m, this.ctx.scene, this.ctx.camera, m.geometry, m.material, null, v.lights, v.clip, null);
      this.stats.state = this.pipe ? 'building' : 'failed';
    } catch (e) {
      this.stats.state = 'failed';
      console.warn('[nightin] could not prepare the rain shader', e);
    } finally {
      indoorView.noting?.(false);
      r._finishPreCompile();
      v.lights.setLights(lit);
      this.stats.ms += Math.round(performance.now() - t0);
    }
    void this.ready;
    return flight.length ? Promise.allSettled(flight).then(() => { void this.ready; }) : undefined;
  }
}
