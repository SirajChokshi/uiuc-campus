
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { pacingOf, type Pacing } from '../core/pipelines.ts';
import { whenLost } from '../core/popin/cost-idle.ts';
import type { Any } from './api.ts';
import { fadeKind, fadeMask, fadeShare, splice } from './portsight-fade-shader.ts';

const T: Any = TSL;
const SLICE = 3;
const KEPT = 128;

export interface Held {
  code: number;
  waiting: boolean;
  arriving: boolean;
  covers?: boolean;
  saw?(ready: boolean, plain: boolean): void;
}
export type Fading = THREE.Object3D & { _fade?: Held | null };

let stockOutput: Any = null;
function patchMaterials() {
  if (stockOutput) return;
  (THREE.Object3D.prototype as Any)._fadeCode = 0;
  const code = T.reference('_fadeCode', 'float');
  const P: Any = THREE.NodeMaterial.prototype, clip = P.setupClipping, out = P.setupOutput, watch = P.setupObserver;
  P.setupClipping = function (b: Any) {
    if (b.clippingContext?.popfade && fadeKind(this) !== 'blend') fadeMask(code).not().discard();
    return clip.call(this, b);
  };
  P.setupOutput = stockOutput = function (this: Any, b: Any, node: Any) {
    if (!b.clippingContext?.popfade || fadeKind(this) !== 'blend') return out.call(this, b, node);
    const o = T.vec4(node);
    return out.call(this, b, T.vec4(o.rgb, o.a.mul(fadeShare(code))));
  };
  P.setupObserver = function (b: Any) {
    const o = watch.call(this, b);
    if (b.clippingContext?.popfade) o.hasNode = true;
    return o;
  };
}

function plainOutput(r: Any, m: Any) {
  const from = m.isNodeMaterial ? m : r.library?.getMaterialNodeClass?.(m.type)?.prototype;
  return from != null && (from.setupOutput === stockOutput || from.setupOutput === (THREE.NodeMaterial.prototype as Any).setupOutput);
}

export class FadeDraws {
  count = 0;
  frame = 0;
  readonly variants = { spliced: 0, built: 0 };
  private r: Any;
  private pace: Pacing | undefined;
  private spent = 0;
  private spentIn = -1;
  private webgpu: boolean;
  private marked: Any = null;
  private used = new Map<Fading, Set<Any>>();
  private idle = new Map<Fading, Set<Any>>();
  private flight: Promise<unknown>[] = [];
  private made = new WeakSet<object>();
  private spliced = new Map<unknown, Any>();

  static attach(renderer: THREE.WebGPURenderer, scene: THREE.Scene, camera: THREE.Camera, direct?: Any): FadeDraws | null {
    const r: Any = renderer;
    if (typeof r?._renderObjectDirect !== 'function' || typeof r._objects?.get !== 'function' || typeof r._pipelines?.getForRender !== 'function' ||
      typeof r._pipelines?.isReady !== 'function' || typeof r._nodes?.updateBefore !== 'function' || typeof (THREE.NodeMaterial.prototype as Any).setupClipping !== 'function') return null;
    patchMaterials();
    return new FadeDraws(r, scene, camera, direct ?? r._renderObjectDirect);
  }

  private constructor(r: Any, scene: THREE.Scene, camera: THREE.Camera, direct: Any) {
    this.r = r; this.pace = pacingOf(r); this.webgpu = r.backend?.isWebGPUBackend === true;
    if (this.webgpu) this.derive(r._nodes);
    const paced = r._renderObjectDirect, self = this;
    if (!this.pace) {
      const binds = r._bindings, unbind = binds.deleteForRender, geos = r._geometries, drop = geos.deleteNodeAttributes;
      binds.deleteForRender = (ro: Any) => (binds.has(ro) && binds.get(ro).initialized ? unbind.call(binds, ro) : binds.delete(ro));
      if (drop) geos.deleteNodeAttributes = (ro: Any) => { if (ro.attributes !== null || r._nodes.get(ro).nodeBuilderState) drop.call(geos, ro); };
    }
    r._renderObjectDirect = function (o: Any, m: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) {
      const h: Held | null | undefined = self.count === 0 ? null : o._fade;
      if (h == null || cam !== camera || s !== scene || r._currentSourceMaterial || r._currentRenderBundle || !clip || clip.cacheKey !== '')
        return paced.call(r, o, m, s, cam, lights, group, clip, pass);
      if (fadeKind(m) === 'switch') {
        if (h.waiting ? !h.arriving : Math.abs(h.code) < 0.5) paced.call(r, o, m, s, cam, lights, group, clip, pass);
        return;
      }
      const mark = (self.marked ??= Object.assign(Object.create(clip), { cacheKey: 'popfade-whole', popfade: 'whole' })), id = pass === 'backSide' ? 'popfade-back' : 'popfade';
      if (h.waiting) {
        if (h.covers && !h.arriving) self.pace?.pass(o);
        if (!h.arriving) paced.call(r, o, m, s, cam, lights, group, clip, pass);
        const plain = h.arriving ? self.prepare(o, m, s, cam, lights, group, clip, pass, false) : true;
        if (h.covers && h.arriving && plain) self.pace?.pass(o);
        const faded = (plain || self.built(o, m, s, cam, lights, clip, pass)) && self.prepare(o, m, s, cam, lights, group, mark, id, true);
        h.saw?.(plain && faded, plain);
        return;
      }
      if (h.code === 0) return paced.call(r, o, m, s, cam, lights, group, clip, pass);
      if (h.code >= 1 || h.code <= -1) return;
      o._fadeCode = h.code;
      const ro = r._objects.get(o, m, s, cam, lights, r._currentRenderContext, mark, id);
      self.keep(o, ro);
      if (self.failed(ro)) return paced.call(r, o, m, s, cam, lights, group, clip, pass);
      if (self.pace?.pacing && self.webgpu && !r._pipelines.isReady(ro) && self.person(o, s) && !self.prepare(o, m, s, cam, lights, group, mark, id, true)) {
        if (Math.abs(h.code) < 0.5) paced.call(r, o, m, s, cam, lights, group, clip, pass);
        return;
      }
      direct.call(r, o, m, s, cam, lights, group, mark, id);
    };
  }

  private derive(nodes: Any) {
    const cache = nodes.nodeBuilderCache, get = nodes.getForRender;
    if (!(cache instanceof Map) || typeof get !== 'function') return;
    nodes.getForRender = (ro: Any) => {
      if (!ro.clippingContext?.popfade) return get.call(nodes, ro);
      const data = nodes.get(ro);
      if (data.nodeBuilderState !== undefined) return data.nodeBuilderState;
      const key = ro.initialCacheKey;
      let st = this.spliced.get(key);
      if (st === undefined && !cache.has(key)) {
        const plain = this.plainOf(ro), m = ro.material, blend = fadeKind(m) === 'blend';
        try { st = plain && !(blend && !plainOutput(this.r, m)) ? splice(plain, blend, m.premultipliedAlpha === true) : null; } catch (e) { console.warn('[portsight]', e); st = null; }
        if (st) {
          this.variants.spliced++;
          this.spliced.set(key, st);
          if (this.spliced.size > 256) this.spliced.delete(this.spliced.keys().next().value);
        } else this.variants.built++;
      }
      if (!st) return get.call(nodes, ro);
      st.usedTimes++;
      return (data.nodeBuilderState = st);
    };
  }

  private plainOf(ro: Any) {
    if (typeof ro.getCacheKey !== 'function') return null;
    const own = ro.clippingContextCacheKey;
    ro.clippingContextCacheKey = '';
    try { return this.r._nodes.nodeBuilderCache.get(ro.getCacheKey()) ?? null; } finally { ro.clippingContextCacheKey = own; }
  }

  private built(o: Any, m: Any, s: Any, cam: Any, lights: Any, clip: Any, pass: Any) {
    return this.made.has(o) && !!this.r._objects.get(o, m, s, cam, lights, this.r._currentRenderContext, clip, pass)._nodeBuilderState;
  }

  private person(o: Any, s: Any) {
    while (o.parent && o.parent !== s) o = o.parent;
    return o.name === 'character';
  }

  private failed(ro: Any) {
    const pipes = this.r._pipelines, p = pipes.has(ro) ? pipes.get(ro).pipeline : undefined;
    return p !== undefined && !pipes.isReady(ro) && !!this.r.backend.get(p).error;
  }

  private keep(o: Fading, ro: Any) {
    let set = this.used.get(o);
    if (!set) {
      set = this.idle.get(o);
      if (set) this.idle.delete(o); else set = new Set();
      this.used.set(o, set);
    }
    if (set.has(ro)) return;
    set.add(ro);
    whenLost(ro, this.lost);
  }

  private lost = (ro: Any) => {
    const o = ro.object, live = this.used.get(o);
    if (live) { live.delete(ro); return; }
    const set = this.idle.get(o);
    if (!set?.delete(ro)) return;
    if (this.r._objects._renderObjects?.has(ro)) ro.dispose();
    if (!set.size) this.idle.delete(o);
  };

  private prepare(o: Any, m: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any, faded: boolean) {
    const r = this.r, pipes = r._pipelines;
    if (this.spentIn !== this.frame) { this.spentIn = this.frame; this.spent = 0; }
    if (this.spent > SLICE && !this.made.has(o)) return false;
    const ro = r._objects.get(o, m, s, cam, lights, r._currentRenderContext, clip, pass);
    if (faded) this.keep(o, ro);
    if (pipes.has(ro) && pipes.isReady(ro)) return true;
    if (pipes.has(ro) && pipes.get(ro).pipeline) return !!r.backend.get(pipes.get(ro).pipeline).error;
    if (this.spent > SLICE) return false;
    this.made.add(o);
    const t = performance.now();
    ro.drawRange = o.geometry.drawRange; ro.group = group;
    r._nodes.updateBefore(ro);
    r._geometries.updateForRender(ro);
    r._nodes.updateForRender(ro);
    r._bindings.updateForRender(ro);
    pipes.getForRender(ro, this.webgpu ? this.flight : null);
    r._nodes.updateAfter(ro);
    this.flight.length = 0;
    this.spent += performance.now() - t;
    return pipes.isReady(ro);
  }

  release(o: Fading) {
    const set = this.used.get(o) ?? this.idle.get(o);
    if (!set) return;
    this.used.delete(o); this.idle.delete(o);
    const all = this.r._objects._renderObjects, pipes = this.r._pipelines;
    let keep = this.webgpu && o._fade == null;
    for (const ro of set) {
      if (!all?.has(ro)) { set.delete(ro); continue; }
      if (!keep || !pipes.isReady(ro)) { keep = false; break; }
    }
    if (!keep || !set.size) { this.free(set); return; }
    this.idle.set(o, set);
    if (this.idle.size > KEPT) { const [k, old] = this.idle.entries().next().value!; this.idle.delete(k); this.free(old); }
  }

  private free(set: Set<Any>) {
    for (const ro of set) if (this.r._objects._renderObjects?.has(ro)) ro.dispose();
  }
}
