import type * as THREE from 'three/webgpu';
import type { IndoorView } from '../core/seamless/indoor-view.ts';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import type { Queue } from './inbind-queue.ts';
import { Slices, release, slicesOn } from './steady-sbuild-slices.ts';



export const buildable = (r: Any) => r?._objects?._renderObjects instanceof Set && typeof r._beginPreCompile === 'function' && typeof r._finishPreCompile === 'function' &&
  typeof r._pipelines?.getForRender === 'function' && typeof r._nodes?.getForRenderCacheKey === 'function' && typeof r._bindings?.deleteForRender === 'function' &&
  typeof r.backend?.bindingUtils?.createBindingsLayout === 'function' && typeof r.backend.bindingUtils.deleteBindGroupData === 'function';

export const drawable = (m: Any, cam: THREE.Camera) => !!m.isMesh && !!m.material && !Array.isArray(m.material) && m.material.visible !== false && !!m.geometry?.attributes?.position && m.layers.test(cam.layers) && !(m.isInstancedMesh && m.count === 0);

export class Maker {
  readonly stats = { built: 0, ms: 0, worst: 0 };
  built = false;
  pending = false;
  spent = 0;
  private slices: Slices | null;
  private slicing = false;
  private r: Any;
  private ctx: Ctx;
  private ahead: Any;
  private q: Queue;
  private kinds = new Map<string, Any>();
  spared: (root: string, m: Any) => boolean = () => false;

  constructor(ctx: Ctx, ahead: Any, q: Queue) { this.ctx = ctx; this.r = ctx.renderer; this.ahead = ahead; this.q = q; this.slices = slicesOn() ? new Slices(this.r._nodes) : null; }

  sliced<T>(order: number, kind: string | undefined, f: (one: (m: Any, order?: number) => Any[]) => T, other?: Any): T {
    this.slicing = !!this.slices;
    try { return this.within(order, kind, f, other); } finally { this.slicing = false; }
  }

  drop(gone: (o: Any) => boolean) { this.slices?.drop(gone); }

  get ready() { return !!this.ahead.view && !this.r._precompilationState && !this.r._isDeviceLost; }

  within<T>(order: number, kind: string | undefined, f: (one: (m: Any, order?: number) => Any[]) => T, other?: Any): T {
    const r = this.r, N = r._nodes, v: IndoorView = this.ahead.view, { scene, camera } = this.ctx, all: Set<Any> = r._objects._renderObjects, B = this.ahead.binds, q = this.q;
    const lit = v.lights.getLights().slice(), flight: Promise<unknown>[] = [], was = { on: B.on, rank: B.rank, kind: B.kind, now: q.now };
    let got: Any[] = [];
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    N.nodeFrame.renderId = ++r.info.calls;
    B.on = true; B.rank = 2; B.kind = kind; q.now = order;
    try {
      r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) => {
        const n = all.size, ro = r._objects.get(o, mat, s, cam, lights, r._currentRenderContext, clip, pass);
        const found = (p: Any) => { if (p) { got.push(p); q.want(p, q.now!); } };
        if (all.size === n) { found(ro.pipeline); return; }
        const key = N.getForRenderCacheKey(ro);
        if (this.pending) { release(r, ro); return; }
        const id = `${key}|${mat.side}|${mat.transparent}|${mat.blending}|${mat.blendSrc}|${mat.blendDst}|${mat.depthWrite}|${mat.depthTest}|${mat.colorWrite}|${mat.alphaToCoverage}|${o.matrixWorld.determinant() < 0}`;
        const had = this.kinds.get(id);
        if (had && N.nodeBuilderCache.has(key) && r._pipelines.caches?.get(had.cacheKey) === had) { ro.dispose(); found(had); return; }
        ro.drawRange = o.geometry.drawRange; ro.group = group;
        const fresh = !N.nodeBuilderCache.has(key), t0 = performance.now();
        let apart = 0;
        if (fresh && this.slicing) {
          const got = this.slices!.advance(ro, key);
          if (got === 'wait') { this.pending = true; release(r, ro); return; }
          if (got === 'done') apart = this.slices!.spent;
        }
        let p: Any;
        try {
          const st = ro.getNodeBuilderState();
          if (N.nodeBuilderCache.get(key) === st && !st.inlight) { st.inlight = true; st.usedTimes++; }
          const L = r.backend.bindingUtils, lent = (ro.getBindings() as Any[]).filter((g) => !r.backend.get(g).layout);
          try {
            for (const g of lent) L.createBindingsLayout(g);
            p = r._pipelines.getForRender(ro, flight);
            if (p && !p.inlight) { p.inlight = true; p.usedTimes++; p.vertexProgram.usedTimes++; if (p.fragmentProgram) p.fragmentProgram.usedTimes++; }
          } finally { for (const g of lent) L.deleteBindGroupData(g); }
        } finally {
          const binds = r._bindings, unbind = binds.deleteForRender;
          binds.deleteForRender = (x: Any) => binds.delete(x);
          try { ro.dispose(); } finally { binds.deleteForRender = unbind; }
        }
        if (fresh) { const took = performance.now() - t0, S = this.stats; this.spent += apart; this.built = true; S.built++; S.ms += took; S.worst = Math.max(S.worst, took); }
        if (p) { this.kinds.set(id, p); q.learn(key, p); }
        found(p);
      };
      return f((m, at = order) => {
        got = []; this.built = this.pending = false; this.spent = 0; q.now = at;
        let top = m;
        while (top.parent && top.parent !== scene) top = top.parent;
        if (top.parent === scene && this.spared(top.name, m)) return got;
        r.renderObject(m, scene, camera, m.geometry, m.material, null, other ?? v.lights, v.clip, null);
        return got;
      });
    } finally {
      B.on = was.on; B.rank = was.rank; B.kind = was.kind; q.now = was.now;
      r._finishPreCompile(); v.lights.setLights(lit);
      for (const p of flight) Promise.resolve(p).catch(() => {});
    }
  }
}
