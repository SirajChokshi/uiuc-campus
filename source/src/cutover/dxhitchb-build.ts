import type * as THREE from 'three/webgpu';
import type { IndoorView } from '../core/seamless/indoor-view.ts';
import type { Any } from './api.ts';
import type { Fit } from './exitwarm-pay.ts';
import { fadeKind } from './portsight-fade-shader.ts';



export const usable = (m: Any, cam: THREE.Camera) => !!m.isMesh && !m.isBatchedMesh && !!m.material && !Array.isArray(m.material) && m.material.visible !== false &&
  m.material.colorWrite !== false && !!m.geometry?.attributes?.position && m.layers.test(cam.layers) &&
  !(m.castShadow && !m.receiveShadow && m.geometry.isInstancedBufferGeometry && !m.geometry.attributes.normal);

export const empty = (m: Any) => (m.isInstancedMesh && m.count === 0) || (m.geometry.isInstancedBufferGeometry && m.geometry.instanceCount === 0);

export class Builder {
  readonly stats = { built: 0, made: 0, ms: 0, worst: 0, failed: 0 };
  readonly flight = new Set<Promise<unknown>>();
  private r: Any;
  private scene: THREE.Scene;
  private cam: THREE.Camera;
  private kinds = new Map<string, Any>();
  private fits = new WeakMap<object, Fit>();
  private jobs = new WeakMap<object, Promise<unknown>>();
  private mark: Any = null;
  private markOf: Any = null;

  constructor(r: Any, scene: THREE.Scene, cam: THREE.Camera) { this.r = r; this.scene = scene; this.cam = cam; }

  fit(p: Any): Fit | undefined { return this.fits.get(p); }

  private fitOf(rc: Any): Fit {
    const U = this.r.backend.utils;
    return { colors: Array.from(U.getCurrentColorFormats(rc)), depth: U.getCurrentDepthStencilFormat(rc) || undefined, samples: U.getSampleCountRenderContext(rc) || 1 };
  }

  within<T>(v: IndoorView, found: (p: Any, tag: number) => void, f: (one: (m: Any, tag: number, fade?: boolean) => boolean) => T): T {
    const r = this.r, N = r._nodes, P = r._pipelines, be = r.backend, all: Set<Any> = r._objects._renderObjects, S = this.stats;
    const lit = v.lights.getLights().slice();
    let fresh = false, failed: unknown = null, tag = 0, fade = false;
    const tell = (p: Any) => { const j = this.jobs.get(p), at = tag; if (j) j.then(() => found(p, at), () => {}); else found(p, at); };
    if (v.clip && this.markOf !== v.clip) { this.markOf = v.clip; this.mark = Object.assign(Object.create(v.clip), { cacheKey: 'popfade-whole', popfade: 'whole' }); }
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    N.nodeFrame.renderId = ++r.info.calls;
    try {
      r._handleObjectFunction = (o: Any, mat: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) => {
        if (failed) return;
        let ro: Any, had: boolean;
        try {
          const n = all.size;
          ro = r._objects.get(o, mat, s, cam, lights, r._currentRenderContext, fade ? this.mark : clip, fade ? (pass === 'backSide' ? 'popfade-back' : 'popfade') : pass);
          had = all.size === n;
          if (had && ro.pipeline) { if (!this.fits.has(ro.pipeline)) this.fits.set(ro.pipeline, this.fitOf(r._currentRenderContext)); tell(ro.pipeline); return; }
        } catch (e) { failed = e; return; }
        try {
          const key = N.getForRenderCacheKey(ro), rc = r._currentRenderContext;
          const id = `${key}|${rc.buildKey}|${fade ? 1 : 0}|${mat.side}|${mat.transparent}|${mat.blending}|${mat.blendSrc}|${mat.blendDst}|${mat.depthWrite}|${mat.depthTest}|${mat.alphaToCoverage}|${o.matrixWorld.determinant() < 0}`;
          const kept = this.kinds.get(id), known = N.nodeBuilderCache.has(key);
          if (kept && P.caches?.get(kept.cacheKey) === kept && (known || fade)) { tell(kept); return; }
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
          if (!known && !fade) { const took = performance.now() - t0; fresh = true; S.built++; S.ms += Math.round(took); S.worst = Math.max(S.worst, Math.round(took)); }
          if (!p) return;
          this.kinds.set(id, p);
          if (!this.fits.has(p)) this.fits.set(p, this.fitOf(rc));
          if (!list.length) { tell(p); return; }
          fresh = true; S.made++;
          const j: Promise<unknown> = Promise.all(list);
          this.jobs.set(p, j); tell(p);
          const over: Promise<unknown> = j.catch(() => {}).then(() => null).then(() => { this.jobs.delete(p); this.flight.delete(over); });
          this.flight.add(over);
        } catch (e) { failed = e; } finally {
          if (!had) {
            const binds = r._bindings, unbind = binds.deleteForRender;
            binds.deleteForRender = (x: Any) => binds.delete(x);
            try { ro.dispose(); } finally { binds.deleteForRender = unbind; }
          }
        }
      };
      return f((m, t, faded = false) => {
        tag = t; fresh = false; failed = null;
        if (faded && (!v.clip || v.clip.cacheKey !== '' || fadeKind(m.material) === 'switch')) return false;
        fade = faded;
        try { r.renderObject(m, this.scene, this.cam, m.geometry, m.material, null, v.lights, v.clip, null); } catch (e) { failed = e; } finally { fade = false; }
        if (failed) { if (S.failed++ === 0) console.warn('[dxhitchb] skipped a mesh', failed); failed = null; }
        return fresh;
      });
    } finally { r._finishPreCompile(); v.lights.setLights(lit); }
  }
}
