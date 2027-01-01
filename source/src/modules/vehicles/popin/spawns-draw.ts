import type * as THREE from 'three/webgpu';
import { dissolving } from './spawns-shader.ts';

type Any = any;

const PASS = 'spawns', BACK = 'spawns-back';

export interface Drawn {
  waiting: boolean;
  failed: boolean;
  readonly copies: readonly THREE.Object3D[];
}

type Copy = THREE.Object3D & { _arriving?: Drawn };

export class DissolveDraws {
  private on = false;
  private hooked = false;
  private direct: Any;
  private hook: Any;
  readonly stats = { variants: 0, ms: 0 };
  private r: Any;
  private flight: Promise<unknown>[];
  private background: boolean;

  static attach(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera): DissolveDraws | null {
    const r: Any = renderer;
    if (typeof r?._renderObjectDirect !== 'function' || typeof r._objects?.get !== 'function' || typeof r._pipelines?.getForRender !== 'function' ||
      typeof r._pipelines?.isReady !== 'function' || typeof r._nodes?.updateBefore !== 'function' || typeof r._nodes?.getForRenderCacheKey !== 'function' ||
      !(r._nodes.nodeBuilderCache instanceof Map) || typeof r._geometries?.updateForRender !== 'function' || typeof r._bindings?.updateForRender !== 'function') return null;
    return new DissolveDraws(r, scene, camera);
  }

  private constructor(r: Any, scene: THREE.Scene, camera: THREE.Camera) {
    this.r = r; this.flight = []; this.background = r.backend?.isWebGPUBackend === true;
    const self = this;
    this.hook = function (o: Any, m: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) {
      const direct = self.direct, d: Drawn | undefined = self.on ? o._arriving : undefined;
      if (d === undefined) return direct.call(r, o, m, s, cam, lights, group, clip, pass);
      if (cam !== camera || s !== scene || r._currentSourceMaterial || r._currentRenderBundle || d.failed) return;
      const id = pass === 'backSide' ? BACK : PASS;
      const ro = r._objects.get(o, m, s, cam, lights, r._currentRenderContext, clip, id);
      if (!r._pipelines.isReady(ro) && !self.prepare(ro, o, m, s, cam, lights, group, clip, pass, direct, d)) return;
      if (d.waiting) {
        let all = true;
        for (const c of d.copies as readonly THREE.Mesh[]) {
          if (c === o) continue;
          const q = r._objects.get(c, c.material, s, cam, lights, r._currentRenderContext, clip, PASS);
          if (!r._pipelines.isReady(q) && !self.prepare(q, c, c.material, s, cam, lights, null, clip, null, direct, d)) all = false;
        }
        if (all) d.waiting = false;
        return;
      }
      direct.call(r, o, m, s, cam, lights, group, clip, id);
    };
  }

  mark(o: Copy, d: Drawn) { o._arriving = d; }

  use(on: boolean) {
    const r = this.r;
    this.on = on;
    if (on && !this.hooked) { this.direct = r._renderObjectDirect; r._renderObjectDirect = this.hook; this.hooked = true; }
    else if (!on && this.hooked && r._renderObjectDirect === this.hook && r._handleObjectFunction !== this.hook) { r._renderObjectDirect = this.direct; this.hooked = false; }
  }

  private prepare(ro: Any, o: Any, m: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any, direct: Any, d: Drawn) {
    const r = this.r, { _nodes: nodes, _pipelines: pipes } = r;
    if (!pipes.get(ro).pipeline) {
      if (!nodes.get(ro).nodeBuilderState) {
        let plain = nodes.nodeBuilderCache.get(nodes.getForRenderCacheKey(ro));
        if (!plain) {
          const n = o.count;
          o.count = 0;
          try { direct.call(r, o, m, s, cam, lights, group, clip, pass); } finally { o.count = n; }
          plain = r._objects.get(o, m, s, cam, lights, r._currentRenderContext, clip, pass)._nodeBuilderState;
          if (!plain) return false;
        }
        const t = performance.now(), st = dissolving(plain);
        if (!st) { d.failed = true; return false; }
        if (!st.counted) { st.counted = true; this.stats.variants++; this.stats.ms += performance.now() - t; }
        st.usedTimes++;
        nodes.get(ro).nodeBuilderState = st;
      }
      ro.drawRange = o.geometry.drawRange; ro.group = group;
      nodes.updateBefore(ro);
      r._geometries.updateForRender(ro);
      nodes.updateForRender(ro);
      r._bindings.updateForRender(ro);
      pipes.getForRender(ro, this.background ? this.flight : null);
      nodes.updateAfter(ro);
      this.flight.length = 0;
    }
    if (pipes.isReady(ro)) return true;
    const p = pipes.get(ro).pipeline;
    if (p && r.backend.get(p).error) d.failed = true;
    return false;
  }
}
