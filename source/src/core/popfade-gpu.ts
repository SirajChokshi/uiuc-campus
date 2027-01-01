import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { pacingOf, type Pacing } from './pipelines.ts';
import { fadeKind, fadeMask, fadeShare, timedCode } from './popfade-shader.ts';
import { hasRoom, splice } from './popfade-splice.ts';
import { whenLost } from './popin/cost-idle.ts';

type Any = any;
const T: Any = TSL;

const SLICE = 3;

export interface Held {
  code: number;
  copies?: boolean;
  own?: string;
  ready?: boolean;
  waiting: boolean;
  arriving: boolean;
  covers?: boolean;
  saw?(ready: boolean, plain: boolean): void;
}

export type Fading = THREE.Object3D & { _fade?: Held | null; _fadeCode?: number; _fadeCopies?: THREE.InstancedBufferAttribute; _fadeRoom?: boolean };

let installed = false;
let stockOutput: Any = null;
const codes: Record<string, Any> = {};
const codeOf = (kind: string): Any => (codes[kind] ??= kind === 'copies' ? T.varying(timedCode(T.referenceAttribute('_fadeCopies', 'float'), T.reference('_fadeCode', 'float'))) : T.reference('_fadeCode', 'float'));

function patchMaterials() {
  if (installed) return;
  installed = true;
  (THREE.Object3D.prototype as Any)._fadeCode = 0;
  const P: Any = THREE.NodeMaterial.prototype, clip = P.setupClipping, out = P.setupOutput, watch = P.setupObserver;
  P.setupClipping = function (b: Any) {
    const kind = b.clippingContext?.popfade;
    if (kind !== undefined && fadeKind(this) !== 'blend') fadeMask(codeOf(kind)).not().discard();
    return clip.call(this, b);
  };
  P.setupOutput = function (b: Any, node: Any) {
    const kind = b.clippingContext?.popfade;
    if (kind === undefined || fadeKind(this) !== 'blend') return out.call(this, b, node);
    const o = T.vec4(node);
    return out.call(this, b, T.vec4(o.rgb, o.a.mul(fadeShare(codeOf(kind)))));
  };
  stockOutput = P.setupOutput;
  P.setupObserver = function (b: Any) {
    const o = watch.call(this, b);
    if (b.clippingContext?.popfade !== undefined) o.hasNode = true;
    return o;
  };
}

const KEPT = 128;

function plainOutput(r: Any, m: Any) {
  const from = m.isNodeMaterial ? m : r.library?.getMaterialNodeClass?.(m.type)?.prototype;
  return from != null && (from.setupOutput === stockOutput || from.setupOutput === (THREE.NodeMaterial.prototype as Any).setupOutput);
}

const PASS: Record<string, string> = { whole: 'popfade', wholebackSide: 'popfade-back', copies: 'popfade-copies', copiesbackSide: 'popfade-copies-back' };

export function ownStamps(stamp: Any) {
  const key = `own${stamp.id}`;
  if (!codes[key]) {
    codes[key] = T.varying(timedCode(stamp, T.reference('_fadeCode', 'float')));
    PASS[key] = `popfade-${key}`; PASS[key + 'backSide'] = `popfade-${key}-back`;
  }
  return key;
}

export class FadeDraws {
  count = 0;
  frame = 0;
  private r: Any;
  private pace: Pacing | undefined;
  private spent = 0;
  private spentIn = -1;
  private webgpu: boolean;
  private marks: Record<string, Any> = {};
  private used = new Map<Fading, Set<Any>>();
  private idle = new Map<Fading, Set<Any>>();
  private flight: Promise<unknown>[] = [];
  private made = new WeakSet<object>();
  private spliced = new Map<unknown, Any>();
  readonly variants = { spliced: 0, built: 0 };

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
    if (paced === direct) {
      const binds = r._bindings, unbind = binds.deleteForRender, geos = r._geometries, drop = geos.deleteNodeAttributes;
      binds.deleteForRender = (ro: Any) => (binds.has(ro) && binds.get(ro).initialized ? unbind.call(binds, ro) : binds.delete(ro));
      if (drop) geos.deleteNodeAttributes = (ro: Any) => { if (ro.attributes !== null || r._nodes.get(ro).nodeBuilderState) drop.call(geos, ro); };
    }
    r._renderObjectDirect = function (o: Any, m: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any) {
      const h: Held | null | undefined = self.count === 0 ? null : o._fade;
      if (h == null || cam !== camera || s !== scene || r._currentSourceMaterial || r._currentRenderBundle || !clip || clip.cacheKey !== '')
        return paced.call(r, o, m, s, cam, lights, group, clip, pass);
      const kind = fadeKind(m), mode = h.own ?? (h.copies ? 'copies' : 'whole');
      if (kind === 'switch') {
        if (h.copies || (h.waiting ? !h.arriving : Math.abs(h.code) < 0.5)) paced.call(r, o, m, s, cam, lights, group, clip, pass);
        return;
      }
      const mark = self.mark(clip, mode), id = PASS[pass === 'backSide' ? mode + pass : mode];
      if (h.waiting) {
        if (h.covers && !h.arriving) self.pace?.pass(o);
        if (!h.arriving) paced.call(r, o, m, s, cam, lights, group, clip, pass);
        const plain = h.arriving ? self.prepare(o, m, s, cam, lights, group, clip, pass, false) : true;
        if (h.covers && h.arriving && plain) self.pace?.pass(o);
        const faded = (plain || self.built(o, m, s, cam, lights, clip, pass)) && self.prepare(o, m, s, cam, lights, group, mark, id, true);
        h.saw?.(plain && faded, plain);
        return;
      }
      if (h.copies) {
        const layer = h.ready !== undefined;
        o._fadeCode = h.code;
        const ok = self.room(o, m, s, cam, lights, group, clip, pass, layer) && self.prepare(o, m, s, cam, lights, group, mark, id, true);
        if (!h.own) o._fadeRoom = ok ? true : self.refused(o, m, s, cam, lights, clip, pass, mark, id) ? false : o._fadeRoom;
        if (layer) { h.ready = ok; if (!ok || o.geometry.drawRange.count === 0) return; }
        else if (!ok) return paced.call(r, o, m, s, cam, lights, group, clip, pass);
      } else {
        if (h.code === 0) return paced.call(r, o, m, s, cam, lights, group, clip, pass);
        if (h.code >= 1 || h.code <= -1) return;
        o._fadeCode = h.code;
        const ro = r._objects.get(o, m, s, cam, lights, r._currentRenderContext, mark, id);
        self.keep(o, ro);
        if (self.failed(ro)) return paced.call(r, o, m, s, cam, lights, group, clip, pass);
      }
      direct.call(r, o, m, s, cam, lights, group, mark, id);
    };
  }

  private derive(nodes: Any) {
    const cache = nodes.nodeBuilderCache, get = nodes.getForRender;
    if (!(cache instanceof Map) || typeof get !== 'function') return;
    nodes.getForRender = (ro: Any) => {
      const mode = ro.clippingContext?.popfade;
      if (mode !== 'whole' && mode !== 'copies') return get.call(nodes, ro);
      const data = nodes.get(ro);
      if (data.nodeBuilderState !== undefined) return data.nodeBuilderState;
      const key = ro.initialCacheKey;
      let st = this.spliced.get(key);
      if (st === undefined && !cache.has(key)) {
        const plain = this.plainOf(ro), m = ro.material, blend = fadeKind(m) === 'blend';
        try { st = plain && !(blend && !plainOutput(this.r, m)) ? splice(plain, { copies: mode === 'copies', blend, premultiplied: m.premultipliedAlpha === true }) : null; } catch (e) { console.warn('[popfade]', e); st = null; }
        if (st) {
          this.variants.spliced++;
          this.spliced.set(key, st);
          if (this.spliced.size > 512) this.spliced.delete(this.spliced.keys().next().value);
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

  private failed(ro: Any) {
    const pipes = this.r._pipelines, p = pipes.has(ro) ? pipes.get(ro).pipeline : undefined;
    return p !== undefined && !pipes.isReady(ro) && !!this.r.backend.get(p).error;
  }

  private room(o: Any, m: Any, s: Any, cam: Any, lights: Any, group: Any, clip: Any, pass: Any, layer: boolean) {
    if (layer) this.prepare(o, m, s, cam, lights, group, clip, pass, true);
    const ro = this.r._objects.get(o, m, s, cam, lights, this.r._currentRenderContext, clip, pass), st = ro._nodeBuilderState;
    if (!st || !ro.attributes) return false;
    return (st.popfadeRoom ??= hasRoom(st, ro.attributes));
  }

  private refused(o: Any, m: Any, s: Any, cam: Any, lights: Any, clip: Any, pass: Any, mark: Any, id: Any) {
    const ctx = this.r._currentRenderContext;
    if (this.r._objects.get(o, m, s, cam, lights, ctx, clip, pass)._nodeBuilderState?.popfadeRoom === false) return true;
    return this.made.has(o) && this.failed(this.r._objects.get(o, m, s, cam, lights, ctx, mark, id));
  }

  private mark(clip: Any, mode: string) {
    return (this.marks[mode] ??= Object.assign(Object.create(clip), { cacheKey: `popfade-${mode}`, popfade: mode }));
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
    if (pipes.has(ro) && pipes.get(ro).pipeline) return !!r.backend.get(pipes.get(ro).pipeline).error && !(faded && o._fade?.copies);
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
      const mode = ro.clippingContext?.popfade;
      if (!keep || (mode !== 'whole' && mode !== 'copies') || (o as Any).isMesh !== true || (mode === 'copies' && (o as Any).isInstancedMesh !== true) || !pipes.isReady(ro)) { keep = false; break; }
    }
    if (!keep || !set.size) { this.free(set); return; }
    this.idle.set(o, set);
    if (this.idle.size > KEPT) { const [k, old] = this.idle.entries().next().value!; this.idle.delete(k); this.free(old); }
  }

  private free(set: Set<Any>) {
    for (const ro of set) if (this.r._objects._renderObjects?.has(ro)) ro.dispose();
  }
}
