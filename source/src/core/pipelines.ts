import { codeLength } from './hillclimb/sweep/sweep-heap-shaders.ts';
import type * as THREE from 'three/webgpu';
import type { DrawChecks } from './draw-checks.ts';
import { FLIGHT, offerAhead, Throttle, type Preparer } from './prepare-ahead.ts';
import { offerPass } from './prepare-pass.ts';
import { HeldUploads } from './held-uploads.ts';
import { steadyShaderKeys } from './shaderkeys.ts';
import { shareShadowGraphs } from './hillclimb/start/stshade-shadows.ts';
import { offerLater, type LaterPasses } from './later-passes.ts';

type Any = any;

const SLICE = 4;
const PATIENT = 30;
const EVERYWHERE = 5e4;
const KEEP_PIPELINES = 256, KEEP_STATES = 160, IN_FLIGHT = 32;

export interface Pacing {
  readonly pacing: boolean;
  drew(o: object): boolean;
  pass(o: object): void;
  waited(o: object): boolean;
  readonly frames: number;
  follow(f: () => void): void;
  shader?(ro: Any): Any;
}
const paces = new WeakMap<object, Pacing>();
export const pacingOf = (renderer: object): Pacing | undefined => paces.get(renderer);

export class Pipelines {
  readonly stats = { built: 0, compiled: 0, reused: 0, pending: 0 };
  private r: Any;
  private mode: 'off' | 'warm' | 'live' = 'off';
  private done = new WeakSet<object>();
  private shown = new WeakSet<object>();
  private held = new WeakMap<object, number>();
  private failed = new WeakSet<object>();
  private followers: (() => void)[] = [];
  frames = 0;
  private compiling: Promise<void>[] = [];
  private flight = 0;
  private async = false;
  private closing = false;
  private inMain = false;
  private spent = 0;
  private deferred = 0;
  private backlog = 0;
  private idleStates = new Map<unknown, Any>();
  private idlePipes = new Set<Any>();
  private ok = false;
  private nested = 0;
  private reset = 0;
  private inFrame = false;
  private ahead: Preparer | null = null;
  private throttle = new Throttle();
  private later: LaterPasses | null = null;
  private missed: ((q: Promise<void> | null) => void) | null = null;
  private flying = new WeakMap<object, Promise<void>>();
  private uploads: HeldUploads | null = null;

  constructor(renderer: THREE.WebGPURenderer, scene: THREE.Scene, cam: THREE.Camera) {
    const r: Any = (this.r = renderer);
    const { _nodes: nodes, _pipelines: pipes, backend } = r;
    if (!nodes?.nodeBuilderCache || !nodes.getForRenderCacheKey || !pipes?._getRenderPipeline || !r._renderObjectDirect || !r._renderObjects) return;
    this.ok = true; paces.set(r, this);
    offerPass(renderer, {
      mode: () => this.mode, frame: () => this.reset, busy: () => this.backlog > 0, closing: () => this.closing,
      track: (q) => { this.flight++; this.compiling.push(q.finally(() => this.flight--)); },
    });
    live = this;
    this.async = !!backend.isWebGPUBackend;
    if (this.async) { const u = new HeldUploads(backend); if (u.usable) this.uploads = u; }
    steadyShaderKeys(r); shareShadowGraphs(r);
    this.retain(nodes, pipes);
    this.later = offerLater(r, { track: (q) => this.track(q), pin: (key, st, p) => this.pin(key, st, p) });
    this.ahead = offerAhead(r, scene, cam, {
      mode: () => this.mode, closing: () => this.closing, room: () => this.throttle.allows(this.flight, FLIGHT, performance.now()), busy: () => this.backlog > 0,
      track: (q) => this.track(q),
      pin: (key, st, p) => this.pin(key, st, p),
      idle: () => this.throttle.reset(),
      later: (draw, missed) => {
        const was = this.missed, direct = r._renderObjectDirect;
        this.missed = missed;
        r._renderObjectDirect = (o: Any, m: Any, s: Any, c: Any, l: Any, g: Any, k: Any, id: Any) => {
          direct.call(r, o, m, s, c, l, g, k, id);
          if (this.flight === 0) return;
          const ro = r._objects.get(o, m, s, c, l, r._currentRenderContext, k, id), p = pipes.has(ro) ? pipes.get(ro).pipeline : undefined;
          if (p && !pipes.isReady(ro) && !backend.get(p).error) missed(this.flying.get(p) ?? null);
        };
        try { draw(); } finally { this.missed = was; r._renderObjectDirect = direct; }
      },
    });

    const get = pipes._getRenderPipeline.bind(pipes);
    const make = (ro: Any, vs: Any, fs: Any, key: Any, promises: Any) => {
      const had = pipes.caches?.size, p = get(ro, vs, fs, key, promises);
      if (this.uploads && pipes.caches?.size !== had) this.uploads.compiled(codeLength(vs) + codeLength(fs), promises?.length ? promises[promises.length - 1] : undefined);
      return p;
    };
    pipes._getRenderPipeline = (ro: Any, vs: Any, fs: Any, key: Any, promises: Any) => {
      this.stats.compiled++;
      if (promises || !(this.inMain || this.missed) || !this.async || this.closing) {
        const p = make(ro, vs, fs, key, promises ?? null);
        if (promises?.length) this.flying.set(p, promises[promises.length - 1]);
        return p;
      }
      const list: Promise<void>[] = [];
      const p = make(ro, vs, fs, key, list);
      for (const q of list) { this.flying.set(p, q); this.track(q); this.missed?.(q); }
      return p;
    };
    const direct = r._renderObjectDirect, checks: DrawChecks | undefined = r._drawChecks;
    r._renderObjectDirect = (object: Any, material: Any, s: Any, camera: Any, lights: Any, group: Any, clip: Any, passId: Any) => {
      if (this.mode === 'off' || s !== scene || camera !== cam) return direct.call(r, object, material, s, camera, lights, group, clip, passId);
      if (checks !== undefined) {
        const known = checks.offer(object, material, camera, lights, clip, passId);
        if (known !== null) { if (this.done.has(known)) return direct.call(r, object, material, s, camera, lights, group, clip, passId); checks.withdraw(); }
      }
      const ro = r._objects.get(object, material, s, camera, lights, r._currentRenderContext, clip, passId);
      if (this.done.has(ro)) return direct.call(r, object, material, s, camera, lights, group, clip, passId);
      if (this.mode === 'live' && (this.shown.has(object) || object.geometry.boundingSphere?.radius >= EVERYWHERE)) {
        direct.call(r, object, material, s, camera, lights, group, clip, passId);
        if (r._pipelines.isReady(ro)) this.done.add(ro);
        return;
      }
      if (this.mode === 'live' && this.wait(ro)) { this.held.set(object, this.frames); return; }
      const t = performance.now();
      this.inMain = true; this.nested = 0;
      try { direct.call(r, object, material, s, camera, lights, group, clip, passId); } finally { this.inMain = false; }
      if (r._pipelines.isReady(ro)) { this.done.add(ro); this.shown.add(object); }
      else if (r._pipelines.has(ro) && backend.get(r._pipelines.get(ro).pipeline ?? ro).error) { this.done.add(ro); this.failed.add(object); }
      else this.held.set(object, this.frames);
      this.spent += performance.now() - t - this.nested;
    };
    const geos = r._geometries, drop = geos.deleteNodeAttributes;
    if (drop) geos.deleteNodeAttributes = (ro: Any) => { if (ro.attributes !== null || nodes.get(ro).nodeBuilderState) drop.call(geos, ro); };

    const binds = r._bindings, unbind = binds?.deleteForRender;
    if (unbind) binds.deleteForRender = (ro: Any) => (binds.has(ro) && binds.get(ro).initialized ? unbind.call(binds, ro) : binds.delete(ro));

    const list = r._renderObjects;
    r._renderObjects = (items: Any[], camera: Any, s: Any, lights: Any, passId: Any = null) => {
      if (this.inMain) {
        const t = performance.now(), was = this.nested;
        this.inMain = false;
        try { list.call(r, items, camera, s, lights, passId); } finally { this.inMain = true; }
        this.nested = was + performance.now() - t;
        return;
      }
      if (!this.inFrame && this.spent > SLICE && performance.now() - this.reset > 50) this.frame();
      list.call(r, items, camera, s, lights, passId);
    };
  }

  private retain(nodes: Any, pipes: Any) {
    const delNodes = nodes.delete, getNodes = nodes.getForRender;
    nodes.getForRender = (ro: Any) => {
      if (nodes.get(ro).nodeBuilderState) return getNodes.call(nodes, ro);
      const key = nodes.getForRenderCacheKey(ro);
      if (!nodes.nodeBuilderCache.has(key)) this.stats.built++;
      const st = getNodes.call(nodes, ro), idle = this.idleStates.get(key);
      if (idle === st) { idle.usedTimes--; this.idleStates.delete(key); this.stats.reused++; }
      return st;
    };
    nodes.delete = (o: Any) => {
      const st = o.isRenderObject && nodes.has(o) ? nodes.get(o).nodeBuilderState : undefined;
      if (st?.usedTimes === 1) {
        const key = nodes.getForRenderCacheKey(o);
        if (nodes.nodeBuilderCache.get(key) === st) {
          st.usedTimes++;
          this.idleStates.set(key, st);
          if (this.idleStates.size > KEEP_STATES) this.evictState();
        }
      }
      return delNodes.call(nodes, o);
    };
    const make = pipes._getRenderPipeline, get = pipes.getForRender, del = pipes.delete;
    pipes._getRenderPipeline = (...a: Any[]) => {
      const p = make.apply(pipes, a);
      if (!p.kept) { p.kept = true; p.usedTimes++; p.vertexProgram.usedTimes++; p.fragmentProgram.usedTimes++; }
      return p;
    };
    const retire = (p: Any) => {
      if (!p?.kept || p.usedTimes !== 1 || this.idlePipes.has(p)) return;
      this.idlePipes.add(p);
      for (const q of this.idlePipes) {
        if (this.idlePipes.size <= KEEP_PIPELINES) break;
        if (this.r.backend.get(q).pipeline === undefined && !this.r.backend.get(q).error) continue;
        this.idlePipes.delete(q);
        if (q.usedTimes !== 1) continue;
        q.usedTimes = 0; pipes._releasePipeline(q);
        for (const s of [q.vertexProgram, q.fragmentProgram]) if (--s.usedTimes === 0) pipes._releaseProgram(s);
      }
    };
    this.retire = retire;
    pipes.delete = (o: Any) => { const p = pipes.has(o) ? pipes.get(o).pipeline : undefined, out = del.call(pipes, o); retire(p); return out; };
    pipes.getForRender = (ro: Any, promises?: Any) => {
      const old = pipes.get(ro).pipeline, p = get.call(pipes, ro, promises ?? null);
      if (p !== old) { this.idlePipes.delete(p); retire(old); }
      return p;
    };
  }

  private evictState() {
    const [key, st] = this.idleStates.entries().next().value!;
    this.idleStates.delete(key);
    if (--st.usedTimes === 0 && this.r._nodes.nodeBuilderCache.get(key) === st) this.r._nodes.nodeBuilderCache.delete(key);
  }

  private wait(ro: Any) {
    const slice = this.backlog > PATIENT ? SLICE * 3 : SLICE, nodes = this.r._nodes;
    let later = this.flight >= IN_FLIGHT;
    if (!later && this.spent > slice) {
      later = this.spent > 3 * slice || (!nodes.get(ro).nodeBuilderState && !nodes.nodeBuilderCache.has(nodes.getForRenderCacheKey(ro)));
    }
    if (later) this.deferred++;
    return later;
  }

  get pacing() { return this.mode === 'live'; }
  drew(o: object) { return this.mode !== 'live' || this.shown.has(o) || this.failed.has(o); }
  pass(o: object) { this.shown.add(o); }
  waited(o: object) { return this.held.get(o) === this.frames && !this.drew(o); }
  follow(f: () => void) { this.followers.push(f); }
  shader(ro: Any): Any {
    if (ro._nodeBuilderState) return ro._nodeBuilderState;
    const nodes = this.r._nodes, o = ro.object;
    if (nodes.get(ro).nodeBuilderState || nodes.nodeBuilderCache.has(nodes.getForRenderCacheKey(ro))) return ro.getNodeBuilderState();
    const free = this.mode !== 'live' || this.shown.has(o) || o.geometry.boundingSphere?.radius >= EVERYWHERE;
    if (!free && this.wait(ro)) { this.deferred--; return null; }
    const t = performance.now(), st = ro.getNodeBuilderState();
    if (!free) this.spent += performance.now() - t;
    return st;
  }

  draw(render: () => void) {
    this.frame(); this.frames++;
    if (this.ahead !== null && this.ahead.active) this.throttle.frame(this.reset);
    this.inFrame = true;
    try { render(); } finally { this.inFrame = false; }
    if (this.uploads && this.mode === 'live') this.uploads.used();
    for (const f of this.followers) f();
    if (this.ahead !== null && this.ahead.active) this.ahead.tick();
    if (this.later !== null && this.mode === 'live') this.later.tick();
  }

  private track(q: Promise<void>) { this.flight++; this.compiling.push(q.finally(() => this.flight--)); }

  private pin(key: unknown, st: Any, p: Any) {
    const nodes = this.r._nodes;
    if (st) st.usedTimes++;
    p.usedTimes++; p.vertexProgram.usedTimes++; p.fragmentProgram.usedTimes++;
    this.idlePipes.delete(p);
    return () => {
      if (st && --st.usedTimes === 0 && nodes.nodeBuilderCache.get(key) === st) nodes.nodeBuilderCache.delete(key);
      p.usedTimes--; p.vertexProgram.usedTimes--; p.fragmentProgram.usedTimes--;
      this.retire(p);
    };
  }
  private retire: (p: Any) => void = () => {};

  get heldUploads() { return this.uploads?.stats; }

  private frame() {
    this.reset = performance.now();
    this.backlog = this.deferred ? this.backlog + 1 : 0;
    this.stats.pending = this.deferred + this.flight;
    this.spent = this.deferred = 0;
    if (!this.flight) this.compiling = [];
  }

  async warm(draw: () => void) {
    if (!this.ok) { draw(); return; }
    this.mode = 'warm';
    if (this.async) {
      draw();
      this.later?.warm();
      this.uploads?.used();
      this.uploads?.hold();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const limit = new Promise<void>((ok) => { timer = setTimeout(ok, 15000); });
      await Promise.race([Promise.all(this.compiling), limit]);
      clearTimeout(timer);
      this.compiling = [];
    }
    this.closing = true;
    this.uploads?.begin();
    draw();
    this.closing = false;
    this.mode = 'live';
    this.uploads?.used();
  }
}

let live: Pipelines | null = null;
export const hasDrawn = (o: object) => !live || live.drew(o);
