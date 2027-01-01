import * as THREE from 'three/webgpu';
import type { IndoorView } from '../core/seamless/indoor-view.ts';
import type { Any } from './api.ts';
import { deepen } from './inbind-depth.ts';
import type { Fit } from './exitwarm-pay.ts';



export const buildable = (r: Any) => r?.backend?.isWebGPUBackend === true && r._objects?._renderObjects instanceof Set &&
  ['_getPrecompilationState', '_beginPreCompile', '_finishPreCompile', '_renderObjects', 'renderObject', 'compileAsync'].every((k) => typeof r[k] === 'function') &&
  typeof r._pipelines?.getForRender === 'function' && typeof r._nodes?.getForRenderCacheKey === 'function' && typeof r._bindings?.deleteForRender === 'function' &&
  typeof r.backend.bindingUtils?.createBindingsLayout === 'function' && typeof r.backend.bindingUtils.deleteBindGroupData === 'function' &&
  typeof r.backend.utils?.getCurrentColorFormats === 'function' && typeof r.backend.device?.queue?.onSubmittedWorkDone === 'function';

export const drawable = (m: Any, cam: THREE.Camera) => !!m.isMesh && !m.isBatchedMesh && !!m.material && !Array.isArray(m.material) && m.material.visible !== false &&
  m.material.colorWrite !== false && !!m.geometry?.attributes?.position && m.layers.test(cam.layers) && !(m.isInstancedMesh && m.count === 0);

export function outdoors<T>(ctx: { scene: THREE.Scene; renderer: unknown }, env: Any, f: () => T): T {
  const o = env.aside;
  if (!env.within || !o) return f();
  const scene: Any = ctx.scene, r: Any = ctx.renderer, h = env.host;
  const was = { lit: r.lighting, sky: scene.environment, fog: scene.fogNode, sun: h.sun, lending: env.lending };
  scene.remove(env.sun.light); scene.add(o.sun.light);
  r.lighting = o.lighting; h.sun = o.sun; scene.fogNode = o.fog;
  if (o.envRT) scene.environment = o.envRT.texture;
  env.lending = true;
  try { return f(); } finally {
    env.lending = was.lending;
    scene.remove(o.sun.light); scene.add(env.sun.light);
    r.lighting = was.lit; h.sun = was.sun; scene.environment = was.sky; scene.fogNode = was.fog;
  }
}

export function indoors<T>(env: Any, f: () => T): T {
  const g = env.indoor?.rig;
  if (!env.within || !g || !env.envRT || g.envRT === env.envRT) return f();
  const was = g.envRT;
  g.envRT = env.envRT;
  try { return f(); } finally { g.envRT = was; }
}

export function learn(r: Any, scene: THREE.Scene, cam: THREE.Camera, target: THREE.RenderTarget): IndoorView | null {
  const g = new THREE.BufferGeometry(), mat = new THREE.MeshBasicMaterial();
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  const was = { t: r.getRenderTarget(), mrt: r.getMRT() }, list = r._renderObjects, own = Object.hasOwn(r, '_renderObjects'), before = scene.onBeforeRender;
  let got: IndoorView | null = null;
  try {
    r.setRenderTarget(target); r.setMRT(null);
    scene.onBeforeRender = () => {};
    r._renderObjects = (items: Any[], c: Any, s: Any, lights: Any) => {
      if (got || s !== scene || !items.length) return;
      const state = r._getPrecompilationState();
      deepen(state.renderContext, target);
      got = { state, lights, lamps: r._renderLists.get(s, c, r.lighting).lightsArray.slice(), clip: items[0].clippingContext ?? state.renderContext.clippingContext ?? null };
    };
    void Promise.resolve(r.compileAsync(m, cam, scene)).catch(() => {});
  } finally {
    if (own) r._renderObjects = list; else delete r._renderObjects;
    scene.onBeforeRender = before;
    r.setRenderTarget(was.t); r.setMRT(was.mrt);
    g.dispose(); mat.dispose();
  }
  return got;
}

export class Builder {
  readonly stats = { built: 0, made: 0, ms: 0, worst: 0, failed: 0 };
  readonly flight = new Set<Promise<unknown>>();
  private r: Any;
  private scene: THREE.Scene;
  private cam: THREE.Camera;
  private kinds = new Map<string, Any>();
  private fits = new WeakMap<object, Fit>();
  private own = new WeakSet<object>();
  private jobs = new WeakMap<object, Promise<unknown>>();

  constructor(r: Any, scene: THREE.Scene, cam: THREE.Camera) { this.r = r; this.scene = scene; this.cam = cam; }

  made(p: Any) { return this.own.has(p); }
  fit(p: Any): Fit | undefined { return this.fits.get(p); }

  asks: ((p: Any) => void) | null = null;

  within<T>(v: IndoorView, found: (p: Any, tag: number) => void, f: (one: (m: Any, tag: number) => boolean) => T): T {
    const r = this.r, N = r._nodes, P = r._pipelines, be = r.backend, all: Set<Any> = r._objects._renderObjects, S = this.stats;
    const lit = v.lights.getLights().slice();
    let fresh = false, failed: unknown = null, tag = 0;
    const tell = (p: Any) => { const j = this.jobs.get(p), at = tag; if (j) j.then(() => found(p, at), () => {}); else found(p, at); };
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    N.nodeFrame.renderId = ++r.info.calls;
    try {
      r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) => {
        if (failed) return;
        let ro: Any, deferred: Any = null, kept = false;
        try {
          const n = all.size, got = r._objects.get(o, mat, s, cam, lights, r._currentRenderContext, clip, pass);
          if (all.size === n) {
            if (got.pipeline) { this.asks?.(got.pipeline); tell(got.pipeline); return; }
            if (!this.asks) return;
            deferred = got;
          } else ro = got;
        } catch (e) { failed = e; return; }
        if (deferred) {
          try {
            deferred.drawRange = o.geometry.drawRange; deferred.group = group;
            deferred.getNodeBuilderState();
            const L = be.bindingUtils, lent = (deferred.getBindings() as Any[]).filter((g) => !be.get(g).layout), list: Promise<unknown>[] = [];
            let p: Any;
            try {
              for (const g of lent) L.createBindingsLayout(g);
              p = P.getForRender(deferred, list);
            } finally { for (const g of lent) L.deleteBindGroupData(g); }
            if (!p) return;
            if (!this.fits.has(p)) { const U = be.utils, rc = r._currentRenderContext; this.fits.set(p, { colors: Array.from(U.getCurrentColorFormats(rc)), depth: U.getCurrentDepthStencilFormat(rc) || undefined, samples: U.getSampleCountRenderContext(rc) || 1 }); }
            this.asks!(p);
            if (!list.length) { tell(p); return; }
            fresh = true; S.made++;
            this.sent(p, list); tell(p);
          } catch (e) { failed = e; }
          return;
        }
        try {
          const key = N.getForRenderCacheKey(ro), rc = r._currentRenderContext;
          const id = `${key}|${rc.buildKey}|${mat.side}|${mat.transparent}|${mat.blending}|${mat.blendSrc}|${mat.blendDst}|${mat.depthWrite}|${mat.depthTest}|${mat.alphaToCoverage}|${o.matrixWorld.determinant() < 0}`;
          const had = this.kinds.get(id), known = N.nodeBuilderCache.has(key);
          if (!this.asks && had && known && P.caches?.get(had.cacheKey) === had) { tell(had); return; }
          ro.drawRange = o.geometry.drawRange; ro.group = group;
          const t0 = performance.now(), st = ro.getNodeBuilderState();
          if (N.nodeBuilderCache.get(key) === st && !st.inlight) { st.inlight = true; st.usedTimes++; }
          const L = be.bindingUtils, lent = (ro.getBindings() as Any[]).filter((g) => !be.get(g).layout), list: Promise<unknown>[] = [];
          let p: Any;
          try {
            for (const g of lent) L.createBindingsLayout(g);
            p = P.getForRender(ro, list);
            if (p && !p.inlight) { p.inlight = true; p.usedTimes++; p.vertexProgram.usedTimes++; if (p.fragmentProgram) p.fragmentProgram.usedTimes++; }
          } finally { for (const g of lent) L.deleteBindGroupData(g); }
          if (!known) { const took = performance.now() - t0; fresh = true; S.built++; S.ms += Math.round(took); S.worst = Math.max(S.worst, Math.round(took)); }
          if (!p) return;
          if (this.asks) { kept = true; this.asks(p); }
          this.kinds.set(id, p);
          if (!this.fits.has(p)) { const U = be.utils; this.fits.set(p, { colors: Array.from(U.getCurrentColorFormats(rc)), depth: U.getCurrentDepthStencilFormat(rc) || undefined, samples: U.getSampleCountRenderContext(rc) || 1 }); }
          if (!list.length) { tell(p); return; }
          fresh = true; S.made++;
          this.sent(p, list); tell(p);
        } catch (e) { failed = e; } finally {
          if (!kept) {
            const binds = r._bindings, unbind = binds.deleteForRender;
            binds.deleteForRender = (x: Any) => binds.delete(x);
            try { ro.dispose(); } catch (e) { failed ??= e; } finally { binds.deleteForRender = unbind; }
          }
        }
      };
      return f((m, t) => {
        tag = t; fresh = false; failed = null;
        r.renderObject(m, this.scene, this.cam, m.geometry, m.material, null, v.lights, v.clip, null);
        if (failed) { if (S.failed++ === 0) console.warn('[exitwarm] skipped a mesh', failed); failed = null; }
        return fresh;
      });
    } finally { r._finishPreCompile(); v.lights.setLights(lit); }
  }

  private sent(p: Any, list: Promise<unknown>[]) {
    const j: Promise<unknown> = Promise.all(list);
    this.jobs.set(p, j); this.own.add(p);
    const over: Promise<unknown> = j.catch(() => {}).then(() => null).then(() => { this.jobs.delete(p); this.flight.delete(over); });
    this.flight.add(over);
  }
}
