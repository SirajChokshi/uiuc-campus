



import * as THREE from 'three/webgpu';

type Any = any;

const LEAST = 3, MOST = 8;
const OWED = 3;
export const FLIGHT = 2;
const SLUGGISH = 1.8, SLOW = 50, CALM = 400;
const STARVE = 1500;
const KEPT = 768;
const SHADOW_WAIT = 90;

export interface AheadHost {
  mode(): 'off' | 'warm' | 'live';
  closing(): boolean;
  room(): boolean;
  track(q: Promise<void>): void;
  busy(): boolean;
  pin(key: unknown, state: Any, pipe: Any): () => void;
  idle(): void;
  later(draw: () => void, missed: (q: Promise<void> | null) => void): void;
}

export interface OffscreenPass {
  name: string;
  target: THREE.RenderTarget;
  eye?: THREE.Camera;
  mrt?: Any;
  lights?: (all: THREE.Light[]) => THREE.Light[];
  after?: number;
  skip?: (m: THREE.Mesh) => boolean;
}
export type PassName = 'view' | 'shadow' | OffscreenPass;

export interface Request {
  roots: readonly (THREE.Object3D | null | undefined)[];
  passes?: readonly PassName[];
  eye?: THREE.Vector3;
  look?: THREE.Vector3;
  hidden?: (o: THREE.Object3D) => boolean;
  casts?: (m: THREE.Mesh) => boolean;
  skip?: (m: THREE.Mesh, pass: string) => boolean;
  rank?: (m: THREE.Mesh, pass: string) => number;
  seconds?: number;
  rehearse?: readonly (() => void)[];
  background?: boolean;
  compile?: (make: () => { p: Any; list: Promise<void>[] }) => { p: Any; list: Promise<void>[] };
  uses?: (p: Any) => void;
  paced?: boolean;
}

interface View { state: Any; camera: Any; lights: Any; lamps: Any[]; clip: Any; override: Any; from?: Any[] }
interface Item { m: Any; mat: Any; group: Any; pass: string; k: number; root: Any }

export class Throttle {
  private last = -1; private usual = 0; private calm = 0; private since = -1;

  frame(now: number) {
    const gap = this.last < 0 ? 0 : now - this.last;
    this.last = now;
    if (gap <= 0) return;
    if (!this.usual) this.usual = Math.min(gap, 100);
    if (gap > SLOW && gap > this.usual * SLUGGISH) { this.calm = now + CALM; this.usual += (Math.min(gap, 250) - this.usual) * 0.02; }
    else this.usual += (gap - this.usual) * 0.05;
  }

  allows(flight: number, most: number, now: number) {
    if (flight >= most) return false;
    if (now >= this.calm) { this.since = -1; return true; }
    if (this.since < 0) this.since = now;
    if (flight > 0 || now - this.since < STARVE) return false;
    this.since = now;
    return true;
  }

  reset() { this.last = this.since = -1; this.usual = this.calm = 0; }
}

const nameOf = (p: PassName) => (typeof p === 'string' ? p : p.name);
const under = (o: Any, root: Any) => { while (o !== null && o !== root) o = o.parent; return o === root; };

export function share(spent: number, done: number, total: number, seconds: number, frame = 16.7) {
  if (seconds <= 0) return MOST;
  if (done <= 0 || spent <= 0) return LEAST;
  const left = (spent / done) * (total - done), frames = Math.max(1, (seconds * 1000) / Math.max(8, frame));
  return Math.min(MOST, Math.max(LEAST, left / frames));
}

const c = new THREE.Vector3();
export function rankOf(m: THREE.Mesh, eye: THREE.Vector3, look?: THREE.Vector3) {
  const g = m.geometry, im = m as THREE.InstancedMesh;
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (im.isInstancedMesh && !im.boundingSphere) im.computeBoundingSphere();
  const s = (im.isInstancedMesh ? im.boundingSphere : null) ?? g.boundingSphere!;
  c.copy(s.center).applyMatrix4(m.matrixWorld).sub(eye);
  const d = c.length(), rad = s.radius * m.matrixWorld.getMaxScaleOnAxis(), gap = Math.max(0, d - rad);
  return look && d > rad ? gap + 12 * (0.5 - 0.5 * (c.dot(look) / d)) : gap;
}

export class Preparation {
  readonly stats = { total: 0, done: 0, built: 0, compiled: 0, failed: 0, ms: 0, worst: 0, turns: 0 };
  seconds: number;
  paused = false;
  readonly finished: Promise<void>;
    items: Item[] = [];
    at = 0;
    rehearsals: (() => void)[];
    passes = new Map<string, PassName>();
    left = new Map<string, number>();
    waiting = new Map<string, Set<Any>>();
    over = false;
    awaited = false;
    request: Request;
  private owner: Preparer;
  private end!: () => void;

  constructor(owner: Preparer, q: Request) {
    this.owner = owner; this.request = q; this.seconds = q.seconds ?? 10; this.rehearsals = [...(q.rehearse ?? [])];
    this.finished = new Promise((ok) => { this.end = ok; });
    const passes = q.passes ?? ['view', 'shadow'];
    for (const p of passes) { this.passes.set(nameOf(p), p); this.left.set(nameOf(p), 0); this.waiting.set(nameOf(p), new Set()); }
    for (const root of q.roots) {
      if (!root) continue;
      root.updateWorldMatrix(true, true);
      const walk = (o: Any) => {
        if (o !== root && !o.visible && !q.hidden?.(o)) return;
        if (o.isMesh && !o.isBatchedMesh && o.geometry?.attributes.position && o.material && !(o.isInstancedMesh && o.count === 0) && !o.geometry.indirect) {
          const k = q.eye ? rankOf(o, q.eye, q.look) : 0;
          const add = (mat: Any, group: Any) => {
            if (!mat?.visible) return;
            for (const p of passes) {
              if (p === 'shadow' ? !(q.casts ? q.casts(o) : o.castShadow) : p === 'view' && o.count === 0) continue;
              if (typeof p !== 'string' && p.skip?.(o)) continue;
              const name = nameOf(p);
              if (q.skip?.(o, name)) continue;
              this.items.push({ m: o, mat, group, pass: name, root, k: k + (q.rank?.(o, name) ?? 0) + (p === 'view' ? 0 : p === 'shadow' ? 2 : p.after ?? 20) });
              this.left.set(name, this.left.get(name)! + 1);
            }
          };
          if (Array.isArray(o.material)) for (const g of o.geometry.groups) add(o.material[g.materialIndex], g); else add(o.material, null);
        }
        for (const kid of o.children) walk(kid);
      };
      walk(root);
    }
    this.items.sort((a, b) => a.k - b.k);
    this.stats.total = this.items.length;
  }

  ready(pass?: string): boolean {
    if (this.over) return true;
    if (this.rehearsals.length) return false;
    if (pass === undefined) { for (const p of this.passes.keys()) if (!this.ready(p)) return false; return true; }
    if (this.left.get(pass)) return false;
    const w = this.waiting.get(pass);
    if (w) for (const p of w) if (this.owner.settled(p)) w.delete(p);
    return !w?.size;
  }

  get compiling() { return this.inFlight > 0; }
  get inFlight() {
    let n = 0;
    for (const w of this.waiting.values()) for (const p of w) { if (this.owner.settled(p)) w.delete(p); else n++; }
    return n;
  }

  stop() { this.close(); }
  close() {
    if (this.over) return;
    this.over = true; this.items = []; this.rehearsals = [];
    this.owner.drop(this);
    this.end();
  }
}

export class Preparer {
  readonly stats = { built: 0, compiled: 0, kept: 0, turns: 0, ms: 0 };
  private r: Any; private scene: Any; private cam: Any; private host: AheadHost;
  private jobs: Preparation[] = [];
  private views = new Map<string, View>();
  private seen = new Map<string, Any>();
  private kept = new Map<Any, () => void>();
  private owed = 0; private last = 0; private frame = 16.7; private blind = 0;
  private unhook: (() => void) | null = null;
  private now: { job: Preparation; pass: string } | null = null;

  constructor(r: Any, scene: THREE.Scene, cam: THREE.Camera, host: AheadHost) { this.r = r; this.scene = scene; this.cam = cam; this.host = host; }

  prepare(q: Request): Preparation {
    const job = new Preparation(this, q);
    this.jobs.push(job);
    this.watch();
    return job;
  }

  need(q: Request): Preparation {
    const job = this.prepare({ ...q, seconds: -1 });
    job.awaited = true;
    this.hurry(job);
    return job;
  }

  private hurry(job: Preparation) {
    const main = this.views.get('view');
    if (!main || this.host.mode() !== 'live' || this.r._isDeviceLost || this.r._precompilationState != null) return;
    try { this.run(job, main, performance.now() + MOST); } catch (e) { console.warn('[prepare] could not prepare shaders ahead', e); job.close(); return; }
    if (job.ready()) job.close();
  }

  defer(draw: () => void): Promise<void> | null {
    if (this.host.mode() === 'off' || this.host.closing()) { draw(); return null; }
    const list: Promise<void>[] = [];
    let missed = false;
    this.host.later(draw, (q) => { missed = true; if (q) list.push(q); });
    return missed ? Promise.all(list).then(() => {}) : null;
  }

  get active() { return this.jobs.length > 0; }

  drop(job: Preparation) {
    const i = this.jobs.indexOf(job);
    if (i >= 0) this.jobs.splice(i, 1);
    if (!this.jobs.length) { this.host.idle(); this.unhook?.(); this.unhook = null; this.views.clear(); this.owed = 0; this.blind = 0; }
  }

  settled(p: Any) { const d = this.r.backend.get(p); return d.pipeline != null || !!d.error; }

  private note(camera: Any, lights: Any, clip: Any): View {
    const r = this.r, rc = r._currentRenderContext;
    return { state: r._getPrecompilationState(), camera, lights, lamps: lights.getLights().slice(), clip: clip ?? rc.clippingContext ?? null, override: this.scene.overrideMaterial };
  }

  private watch() {
    if (this.unhook) return;
    const r = this.r, list = r._renderObjects;
    let on = true;
    const hook = (items: Any[], camera: Any, s: Any, lights: Any, pass: Any = null) => {
      if (on && s === this.scene && pass === null && items.length > 0 && r._precompilationState == null) {
        const over = s.overrideMaterial;
        if (camera === this.cam && !over && r._currentRenderObjectFunction === r.renderObject) this.learn('view', camera, lights, items[0].clippingContext);
        else if (over?.isShadowPassMaterial && !this.views.has('shadow')) this.learn('shadow', camera, lights, items[0].clippingContext);
      }
      return list.call(r, items, camera, s, lights, pass);
    };
    r._renderObjects = hook;
    this.unhook = () => { on = false; if (r._renderObjects === hook) r._renderObjects = list; };
  }

  private learn(name: string, camera: Any, lights: Any, clip: Any) {
    const was = this.views.get(name), r = this.r;
    if (was && was.state.renderContext === r._currentRenderContext && was.state.contextNode === r.contextNode && was.lights === lights && was.state.renderTarget === r._renderTarget) {
      const now = lights.getLights();
      if (now.length !== was.lamps.length || now.some((l: Any, i: number) => l !== was.lamps[i])) was.lamps = now.slice();
      return;
    }
    this.views.set(name, this.note(camera, lights, clip));
  }

  private offscreen(p: OffscreenPass, main: View): View {
    const r = this.r, eye: Any = p.eye ?? new THREE.PerspectiveCamera(), t: Any = p.target;
    r._updateCamera?.(eye, false);
    const mrt = p.mrt ?? null, rc = r._renderContexts.get(t, mrt, 0, eye);
    r._textures.updateRenderTarget(t, 0);
    const d = r._textures.get(t);
    rc.textures = d.textures; rc.depthTexture = d.depthTexture; rc.width = d.width; rc.height = d.height; rc.renderTarget = t;
    rc.depth = t.depthBuffer; rc.stencil = t.stencilBuffer; rc.activeCubeFace = 0; rc.activeMipmapLevel = 0; rc.fullscreenPass = false; rc.camera = eye;
    rc.clippingContext ??= new main.state.renderContext.clippingContext.constructor();
    rc.clippingContext.updateGlobal(this.scene, eye);
    const state = { ...r._getPrecompilationState(), renderTarget: t, activeCubeFace: 0, activeMipmapLevel: 0, mrt, renderContext: rc, item: null };
    return { state, camera: eye, lights: main.lights, lamps: p.lights ? p.lights(main.lamps) : main.lamps, clip: rc.clippingContext, override: null, from: main.lamps };
  }

  tick() {
    if (this.host.mode() !== 'live') return;
    let job: Preparation | undefined, fore = false;
    for (const j of this.jobs) {
      if (j.paused) continue;
      if (j.request.paced && j.at < j.items.length) { job = j; fore = false; break; }
      const bg = !!j.request.background;
      fore ||= !bg;
      if (bg && fore) continue;
      if (j.at >= j.items.length && !j.rehearsals.length) { if (j.ready()) { j.close(); return; } continue; }
      if (!job || (!bg && job.request.background) || j.seconds < job.seconds) job = j;
    }
    if (fore && job?.request.background) return;
    if (!job) return;
    if (job.awaited) { this.hurry(job); return; }
    const t0 = performance.now();
    if (this.last) this.frame += (Math.min(100, t0 - this.last) - this.frame) * 0.1;
    this.last = t0;
    const main = this.views.get('view');
    if (!main || this.r._isDeviceLost || this.r._precompilationState != null) return;
    const paced = !!job.request.paced;
    if (!paced && !this.host.room()) return;
    const S = job.stats, budget = share(S.ms, S.done, S.total, job.seconds, this.frame) * (this.host.busy() ? 0.5 : 1);
    if (!paced && this.owed > 0) { this.owed -= budget; return; }
    try {
      const first = job.rehearsals.shift();
      if (first) this.rehearse(job, first);
      else this.run(job, main, t0 + budget);
      if (first && job.request.background) job.paused = true;
    } catch (e) {
      console.warn('[prepare] could not prepare shaders ahead', e);
      job.close();
      return;
    }
    const took = performance.now() - t0;
    S.ms += took; S.turns++; S.worst = Math.max(S.worst, took);
    this.stats.ms += took; this.stats.turns++;
    this.owed = Math.min(OWED * budget, Math.max(0, took - budget));
    if (job.ready()) job.close();
  }

  private run(job: Preparation, main: View, until: number) {
    const r = this.r, scene = this.scene, S = job.stats, was = S.built + S.compiled;
    let open: View | null = null, lit: Any[] = [], over: Any = null;
    const leave = () => {
      if (!open) return;
      r._finishPreCompile();
      open.lights.setLights(lit); scene.overrideMaterial = over; open = null; this.now = null;
    };
    try {
      while (job.at < job.items.length) {
        const it = job.items[job.at], p = job.passes.get(it.pass)!;
        let v = this.views.get(it.pass);
        if (typeof p !== 'string') {
          if (!v || v.from !== main.lamps) { leave(); v = this.offscreen(p, main); this.views.set(it.pass, v); }
        } else if (!v) {
          if (r.shadowMap.enabled && this.blind++ < SHADOW_WAIT && main.lamps.some((l) => l.castShadow)) {
            const next = job.items.findIndex((q, i) => i > job.at && q.pass !== 'shadow');
            if (next < 0) return;
            [job.items[job.at], job.items[next]] = [job.items[next], it];
            continue;
          }
        }
        job.at++; job.stats.done++; job.left.set(it.pass, job.left.get(it.pass)! - 1);
        if (v && under(it.m, it.root) && (it.group || it.m.material === it.mat) && it.mat.visible && (p === 'shadow' || it.m.layers.test(v.camera.layers))) {
          if (open !== v) {
            leave();
            open = v; lit = v.lights.getLights().slice(); over = scene.overrideMaterial;
            v.lights.setLights(v.lamps); scene.overrideMaterial = v.override;
            r._beginPreCompile({ ...v.state, item: null });
            r._nodes.nodeFrame.renderId = ++r.info.calls;
            r._handleObjectFunction = this.one;
          }
          this.now = { job, pass: it.pass };
          if (p === 'shadow') {
            it.m.onBeforeShadow(r, it.m, v.camera, v.camera, it.m.geometry, v.override, it.group);
            try { r.renderObject(it.m, scene, v.camera, it.m.geometry, it.mat, it.group, v.lights, v.clip, null); }
            finally { it.m.onAfterShadow(r, it.m, v.camera, v.camera, it.m.geometry, v.override, it.group); }
          } else r.renderObject(it.m, scene, v.camera, it.m.geometry, it.mat, it.group, v.lights, v.clip, null);
        }
        if (job.request.background && S.built + S.compiled > was) { job.paused = true; return; }
        if ((!job.awaited && !job.request.paced && !this.host.room()) || performance.now() > until) return;
      }
    } finally { leave(); }
  }

  private one = (o: Any, material: Any, scene: Any, camera: Any, lights: Any, group: Any, clip: Any, pass: Any) => {
    const r = this.r, { job, pass: name } = this.now!, all: Set<Any> = r._objects._renderObjects, nodes = r._nodes, pipes = r._pipelines;
    const n = all.size, ro = r._objects.get(o, material, scene, camera, lights, r._currentRenderContext, clip, pass), mine = all.size > n;
    const wait = (p: Any) => { if (p) job.request.uses?.(p); if (p && !this.settled(p)) job.waiting.get(name)!.add(p); };
    let keep = !mine;
    try {
      const had = !mine && pipes.has(ro) ? pipes.get(ro).pipeline : undefined;
      if (had) { this.hold(ro, had); wait(had); return; }
      const key = nodes.getForRenderCacheKey(ro);
      ro.drawRange = o.geometry.drawRange; ro.group = group;
      const fresh = !nodes.nodeBuilderCache.has(key);
      const state = ro.getNodeBuilderState();
      const id = `${key}|${r.backend.getRenderCacheKey(ro)}`, known = this.seen.get(id);
      if (known && this.kept.has(known)) { wait(known); return; }
      if (fresh) { job.stats.built++; this.stats.built++; }
      const shared = nodes.nodeBuilderCache.get(key) === state;
      r._handleObjectFunction = r._renderObjectDirect;
      try { nodes.updateBefore(ro); nodes.updateForRender(ro); } finally { r._handleObjectFunction = this.one; }
      const list: Promise<void>[] = [], layouts = r.backend.bindingUtils;
      let p: Any;
      const groups: Any[] = ro.getBindings();
      if (shared && typeof layouts?.createBindingsLayout === 'function' && !groups.some((g) => g.bindings.some((b: Any) => b.store))) {
        const lent = groups.filter((g) => !r.backend.get(g).layout);
        try {
          for (const g of lent) layouts.createBindingsLayout(g);
          p = job.request.compile ? job.request.compile(() => ({ p: pipes.getForRender(ro, list), list })).p : pipes.getForRender(ro, list);
        } finally { for (const g of lent) layouts.deleteBindGroupData(g); }
      } else {
        keep = true;
        r._geometries.updateForRender(ro); r._bindings.updateForRender(ro);
        p = pipes.getForRender(ro, list);
      }
      for (const q of list) { this.host.track(q); job.stats.compiled++; this.stats.compiled++; }
      this.hold(ro, p);
      if (shared) this.seen.set(id, p);
      wait(p);
    } catch (e) {
      if (job.stats.failed++ === 0) console.warn('[prepare] skipped a mesh', e);
      keep = !mine;
    } finally { if (!keep && all.has(ro)) ro.dispose(); }
  };

  private hold(ro: Any, p: Any) {
    const nodes = this.r._nodes, key = nodes.getForRenderCacheKey(ro), st = nodes.nodeBuilderCache.get(key);
    if (this.kept.has(p)) return;
    this.kept.set(p, this.host.pin(key, st, p));
    if (this.kept.size > KEPT) {
      const [old, free] = this.kept.entries().next().value!;
      this.kept.delete(old); free();
      for (const [k, q] of this.seen) if (q === old) this.seen.delete(k);
    }
    this.stats.kept = this.kept.size;
  }

  private rehearse(job: Preparation, draw: () => void) {
    const r = this.r, be = r.backend, direct = r._renderObjectDirect, begin = be.beginRender, finish = be.finishRender, pipes = r._pipelines;
    const done = new Set<Any>();
    be.beginRender = be.finishRender = () => {};
    r._renderObjectDirect = (o: Any, material: Any, scene: Any, camera: Any, lights: Any, group: Any, clip: Any, pass: Any) => {
      const ro = r._objects.get(o, material, scene, camera, lights, r._currentRenderContext, clip, pass);
      if (done.has(ro)) return;
      done.add(ro);
      ro.drawRange = o.geometry.drawRange; ro.group = group;
      r._nodes.updateBefore(ro); r._geometries.updateForRender(ro); r._nodes.updateForRender(ro); r._bindings.updateForRender(ro);
      const list: Promise<void>[] = [], p = pipes.getForRender(ro, list);
      for (const q of list) { this.host.track(q); job.stats.compiled++; this.stats.compiled++; }
      this.hold(ro, p);
      if (!this.settled(p)) for (const w of job.waiting.values()) w.add(p);
    };
    try { draw(); } finally { r._renderObjectDirect = direct; be.beginRender = begin; be.finishRender = finish; }
  }
}

const all = new WeakMap<object, Preparer>();
export function offerAhead(r: Any, scene: THREE.Scene, cam: THREE.Camera, host: AheadHost): Preparer | null {
  if (!r.backend?.isWebGPUBackend || !(r._objects?._renderObjects instanceof Set) || typeof r._getPrecompilationState !== 'function' || typeof r._beginPreCompile !== 'function' || typeof r._renderContexts?.get !== 'function' || typeof r.renderObject !== 'function') return null;
  const p = new Preparer(r, scene, cam, host);
  all.set(r, p);
  return p;
}
export const aheadOf = (r: THREE.WebGPURenderer | undefined): Preparer | null => (r && all.get(r)) ?? null;
