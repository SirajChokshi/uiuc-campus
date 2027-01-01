import * as THREE from 'three/webgpu';
import { indoorView, latecomers, type IndoorView } from '../../core/seamless/indoor-view.ts';
import { startupFor } from '../../core/startup.ts';
import type { Ctx } from '../../core/types.ts';
import { maskAhead } from '../player/steadyview/fade.ts';
import { Binds } from './inlight-bind.ts';
import type { N } from './tsl.ts';



const SLICE = 3;
const FIRST = 0, SOON = 1, SHARED = 2, LATER = 3;

const can = (r: N) => r?.backend?.isWebGPUBackend === true && typeof r._renderObjects === 'function' && typeof r._getPrecompilationState === 'function' &&
  typeof r._beginPreCompile === 'function' && typeof r._pipelines?.getForRender === 'function' && typeof r.compileAsync === 'function' && typeof r._nodes?.updateBefore === 'function' &&
  typeof r.backend.bindingUtils?.createBindingsLayout === 'function' && typeof r.backend.bindingUtils.deleteBindGroupData === 'function' && typeof r._bindings?.deleteForRender === 'function';

const RIDERS = new URLSearchParams(globalThis.location?.search ?? '').get('aheadriders') !== 'off';

export class Ahead {
  view: IndoorView | null = null;
  over = false;
  readonly stats = { passes: 0, ms: 0, worst: 0, turns: 0, people: 0, peopleMs: 0, arrivals: 0, arriveMs: 0 };
  readonly binds: Binds;
  extra: ((f: N) => void) | null = null;
  riders: ((walk: () => void) => void) | null = null;
  everyWalk = RIDERS;
  private r: N;
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private post: N;
  private lighting: N;
  private sun: THREE.Light;
  private outer: THREE.Light;
  private owed = 0;

  static of(r: N, scene: THREE.Scene, camera: THREE.Camera, post: N, lighting: N, sun: THREE.Light, outer: THREE.Light) {
    return can(r) ? new Ahead(r, scene, camera, post, lighting, sun, outer) : null;
  }

  private constructor(r: N, scene: THREE.Scene, camera: THREE.Camera, post: N, lighting: N, sun: THREE.Light, outer: THREE.Light) {
    this.r = r; this.scene = scene; this.camera = camera; this.post = post; this.lighting = lighting; this.sun = sun; this.outer = outer; this.binds = new Binds(r);
  }

  watch(target: N) {
    const r = this.r, list = r._renderObjects, self = this;
    r._renderObjects = function (items: N[], cam: N, s: N, lights: N, pass: N = null) {
      if (cam === self.camera && s === self.scene && pass === null && items.length > 0 && r._renderTarget === target && r._currentRenderObjectFunction === r.renderObject && r._handleObjectFunction === r._renderObjectDirect) {
        const was = self.view, lamps: N[] = r._renderLists.get(s, cam, r.lighting).lightsArray;
        if (!was || was.state.renderContext !== r._currentRenderContext || was.lights !== lights || was.lamps.length !== lamps.length) self.view = { state: r._getPrecompilationState(), lights, lamps: lamps.slice(), clip: items[0].clippingContext };
      }
      return list.call(this, items, cam, s, lights, pass);
    };
  }

  learn() {
    const r = this.r, pass = this.post.graph.pass, scene = this.scene, cam = this.camera;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    m.frustumCulled = false;
    const was = { t: r.getRenderTarget(), mrt: r.getMRT(), c: r.contextNode, l: r.lighting }, list = r._renderObjects, own = Object.hasOwn(r, '_renderObjects');
    const parent = this.outer.parent;
    try {
      pass._setupRenderTarget(r);
      pass.setSize(16, 16);
      r.setRenderTarget(pass.renderTarget); r.setMRT(pass._mrt);
      if (pass.contextNode) r.contextNode = pass._getContextNode(r);
      r.lighting = this.lighting;
      if (parent) { parent.remove(this.outer); parent.add(this.sun); }
      r._renderObjects = (items: N[], c: N, s: N, lights: N) => {
        if (s === scene && items.length && !this.view) this.view = { state: r._getPrecompilationState(), lights, lamps: r._renderLists.get(s, c, r.lighting).lightsArray.slice(), clip: items[0].clippingContext };
      };
      void Promise.resolve(r.compileAsync(m, cam, scene)).catch(() => {});
    } finally {
      if (own) r._renderObjects = list; else delete r._renderObjects;
      if (parent) { parent.remove(this.sun); parent.add(this.outer); }
      r.lighting = was.l; r.contextNode = was.c; r.setRenderTarget(was.t); r.setMRT(was.mrt);
      g.dispose(); (m.material as THREE.Material).dispose();
    }
  }

  private todo: { o: N; m: N; s: N; cam: N; lights: N; clip: N; pass: N; group: N; state: N; v: N }[] = [];
  private seen = new Set<N>();
  private walked = false;

  private note(it: N, cam: N, s: N, lights: N, pass: N) {
    if ((!it.object.isQuadMesh && !it.object.userData.rider) || this.seen.has(it.material)) return;
    this.seen.add(it.material);
    this.todo.push({ o: it.object, m: it.material, s, cam, lights, clip: it.clippingContext, pass, group: it.group, state: this.r._getPrecompilationState(), v: it.material.vertexNode });
  }

  private dry(draw: () => void) {
    const r = this.r, list = r._renderObjects, own = Object.hasOwn(r, '_renderObjects'), compute = r.compute;
    r._renderObjects = (items: N[], cam: N, s: N, lights: N, pass: N = null) => { for (const it of items) this.note(it, cam, s, lights, pass); };
    r.compute = () => {};
    try { if (this.riders && this.everyWalk) this.riders(draw); else draw(); } finally {
      if (own) r._renderObjects = list; else delete r._renderObjects;
      r.compute = compute;
    }
  }

  step(still = false, slice = SLICE): boolean {
    if (this.over) return true;
    if (this.owed > 0 && slice === SLICE) { this.owed -= SLICE; return false; }
    const r = this.r, t0 = performance.now(), flight: Promise<unknown>[] = [];
    try {
      this.binds.on = true; this.binds.rank = FIRST;
      if (!this.walked) { this.walked = true; this.dry(() => { this.extra?.({ dt: 0, index: 0, width: 64, height: 64, snap: true, groundY: 0, prevViewProj: new THREE.Matrix4() }); const walk = () => this.post.pipeline.render(); if (this.riders && !this.everyWalk) this.riders(walk); else walk(); }); }
      const tone = r.toneMapping, space = r.outputColorSpace, dither = r.dithering;
      r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.ColorManagement.workingColorSpace; r.dithering = false;
      try { this.build(t0, flight, slice); } finally { r.toneMapping = tone; r.outputColorSpace = space; r.dithering = dither; }
    } catch (e) {
      console.warn('[inlight] could not prepare shaders ahead', e);
      this.todo = [];
    } finally { this.binds.on = false; this.binds.rank = SHARED; }
    for (const p of flight) Promise.resolve(p).catch(() => {});
    const took = performance.now() - t0, S = this.stats;
    S.ms += took; S.worst = Math.max(S.worst, took); S.turns++;
    this.owed = still ? Math.min(took, 30) : Math.min(took * 4, 120);
    if (!this.todo.length) { this.over = true; this.seen.clear(); }
    return this.over;
  }

  private build(t0: number, flight: Promise<unknown>[], slice: number) {
    const r = this.r;
    do {
      const q = this.todo.pop();
      if (!q) break;
      const v = q.m.vertexNode;
      q.m.vertexNode = q.v;
      r._beginPreCompile({ ...q.state, item: null });
      r._nodes.nodeFrame.renderId = ++r.info.calls;
      try {
        const ro = r._objects.get(q.o, q.m, q.s, q.cam, q.lights, q.state.renderContext, q.clip, q.pass);
        ro.drawRange = q.o.geometry.drawRange; ro.group = q.group;
        this.dry(() => r._nodes.updateBefore(ro));
        r._geometries.updateForRender(ro);
        r._nodes.updateForRender(ro);
        r._bindings.updateForRender(ro);
        r._pipelines.getForRender(ro, flight);
      } finally { r._finishPreCompile(); q.m.vertexNode = v; }
      this.stats.passes++;
    } while (performance.now() - t0 < slice);
  }
}

const PEOPLE = 20, EASE = 20, EASE_STILL = 5, EASE_NEAR = 6;
const TURN = 30, ARRIVAL = 400;

const rootOf = (o: THREE.Object3D, scene: THREE.Object3D) => { while (o.parent && o.parent !== scene) o = o.parent; return o; };
const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));
const drawable = (m: N, cam: THREE.Camera) => m.isMesh && m.material && !Array.isArray(m.material) && m.material.visible && m.geometry?.attributes.position && m.layers.test(cam.layers);

class Builder {
  private r: N;
  private ctx: Ctx;
  private ahead: Ahead;
  private kinds = new Map<string, N>();

  constructor(ctx: Ctx, ahead: Ahead) { this.ctx = ctx; this.r = ctx.renderer; this.ahead = ahead; }

  within<T>(rank: number, f: (one: (m: N) => boolean) => T): T {
    const r = this.r, N = r._nodes, v = this.ahead.view!, { scene, camera } = this.ctx, all: Set<N> = r._objects._renderObjects, B = this.ahead.binds;
    const lit = v.lights.getLights().slice(), flight: Promise<unknown>[] = [];
    let built = false;
    v.lights.setLights(v.lamps);
    r._beginPreCompile({ ...v.state, item: null });
    N.nodeFrame.renderId = ++r.info.calls;
    B.on = true; B.rank = rank;
    try {
      r._handleObjectFunction = (o: N, mat: N, s: N, cam: N, lights: N, group: N, clip: N, pass: N) => {
        const n = all.size, ro = r._objects.get(o, mat, s, cam, lights, r._currentRenderContext, clip, pass);
        if (all.size === n) { if (ro.pipeline) B.want(ro.pipeline, rank); return; }
        const key = N.getForRenderCacheKey(ro), kind = `${key}|${mat.side}|${mat.transparent}|${mat.blending}|${mat.depthWrite}|${mat.colorWrite}`;
        const had = this.kinds.get(kind);
        if (had && N.nodeBuilderCache.has(key)) { B.want(had, rank); ro.dispose(); return; }
        ro.drawRange = o.geometry.drawRange; ro.group = group;
        const st = ro.getNodeBuilderState();
        if (N.nodeBuilderCache.get(key) === st && !st.inlight) { st.inlight = true; st.usedTimes++; }
        const L = r.backend.bindingUtils, lent = (ro.getBindings() as N[]).filter((g) => !r.backend.get(g).layout);
        let p: N;
        try {
          for (const g of lent) L.createBindingsLayout(g);
          p = r._pipelines.getForRender(ro, flight);
          if (p && !p.inlight) { p.inlight = true; p.usedTimes++; p.vertexProgram.usedTimes++; if (p.fragmentProgram) p.fragmentProgram.usedTimes++; }
        } finally {
          for (const g of lent) L.deleteBindGroupData(g);
          const binds = r._bindings, unbind = binds.deleteForRender;
          binds.deleteForRender = (x: N) => binds.delete(x);
          try { ro.dispose(); } finally { binds.deleteForRender = unbind; }
        }
        if (p) this.kinds.set(kind, p);
        B.want(p, rank);
        built = true;
      };
      return f((m) => {
        built = false;
        r.renderObject(m, scene, camera, m.geometry, m.material, null, v.lights, v.clip, null);
        return built;
      });
    } finally {
      B.on = false; B.rank = SHARED; r._finishPreCompile(); v.lights.setLights(lit);
      for (const p of flight) Promise.resolve(p).catch(() => {});
    }
  }
}

class People {
  private ctx: Ctx;
  private ahead: Ahead;
  private b: Builder;
  private done = new WeakMap<object, object>();
  private tried = new WeakSet<object>();
  private queue: THREE.Mesh[] = [];
  private mine = new WeakSet<object>();
  private next = 0;

  constructor(ctx: Ctx, ahead: Ahead, b: Builder) { this.ctx = ctx; this.ahead = ahead; this.b = b; }

  private gather() {
    const { scene, camera } = this.ctx, me = this.ctx.services.player?.character?.object as THREE.Object3D | undefined;
    const mats = new Set<object>();
    const add = (o: THREE.Object3D, own = false) => {
      const m = o as THREE.Mesh, mat = m.material as THREE.Material;
      if (!drawable(m, camera) || mats.has(mat) || this.done.get(m) === mat || this.tried.has(mat)) return;
      mats.add(mat);
      if (own) this.mine.add(m);
      this.queue.push(m);
    };
    if (me) maskAhead(me);
    const roots = scene.children.filter((o) => o.visible && (o.name === 'character' || o.name === 'crowd'));
    const far = (o: THREE.Object3D) => (o === me ? -1 : o.name === 'crowd' ? 0 : o.position.distanceTo(camera.position));
    roots.sort((a, b) => far(a) - far(b));
    for (const root of roots.slice(0, 12)) root.traverseVisible((o) => add(o, root === me));
    let more: THREE.Mesh[] = [];
    try { more = indoorView.people?.() ?? []; } catch (e) { indoorView.people = undefined; console.warn('[inlight] no samples of people', e); }
    for (const o of more) add(o);
  }

  tick(still: boolean, near = false) {
    const S = this.ahead.stats, now = performance.now();
    if (!this.ahead.view || S.people >= PEOPLE || now < this.next) return false;
    if (!this.queue.length) { this.gather(); if (!this.queue.length) { this.next = now + 3000; return true; } }
    const built = this.b.within(this.mine.has(this.queue[0]) ? SOON : LATER, (one) => {
      for (let i = 0; i < 8 && this.queue.length; i++) {
        if (i > 0 && !this.mine.has(this.queue[0]) && this.ahead.binds.rank === SOON) break;
        const m = this.queue.shift()!, mat = m.material as THREE.Material;
        if (Array.isArray(mat) || !m.parent) continue;
        this.done.set(m, mat); this.tried.add(mat);
        if (one(m)) { S.people++; return true; }
      }
      return false;
    });
    const took = performance.now() - now;
    S.peopleMs += took;
    this.next = performance.now() + (built ? Math.max(still || near ? 100 : 250, took * (near ? EASE_NEAR : still ? EASE_STILL : EASE)) : 30);
    return !this.queue.length || S.people >= PEOPLE;
  }
}

const STREET = /^(vehicles|transit)([.:]|$)/, HOMES = /^home:/;
export function holdStreet(ctx: Ctx, inside: boolean) {
  const { scene } = ctx, until = inside ? Infinity : ctx.time + 3;
  latecomers.held = (o: THREE.Object3D) => {
    if (ctx.time > until) { latecomers.held = undefined; return false; }
    const root = rootOf(o, scene), n = root.name;
    return STREET.test(n) || (HOMES.test(n) && !(inside && ctx.services.homes?.current));
  };
}

const CALM = 1.5, CALM_NEAR = 1;

export interface Host {
  rig(): { ahead: Ahead | null; prepare(still?: boolean, slice?: number): boolean; sleep(): void } | null;
  bake(): void;
  housed(): boolean;
  shadows(): boolean;
  soon?(): void;
}

export class Preparation {
  private ctx: Ctx;
  private host: Host;
  private calm = 0;
  private stage = 0;
  private people: People | null = null;
  private b: Builder | null = null;
  private rig: ReturnType<Host['rig']> = null;
  private yaw = 0;
  private still = 0;
  private near = false;
  private drawn = false;
  private kind: string | undefined;
  private body: THREE.Object3D | undefined;
  private look = 0;

  constructor(ctx: Ctx, host: Host) {
    this.ctx = ctx; this.host = host;
    indoorView.view = (r) => {
      if (r !== ctx.renderer || this.stage < 0) return undefined;
      if (host.housed()) { this.ready(); return this.rig?.ahead?.view ?? undefined; }
      return this.rig?.ahead?.view ?? null;
    };
    indoorView.noting = (on, kind) => { const b = this.rig?.ahead?.binds; if (b && !this.drawn) { b.on = on; b.rank = host.housed() ? SOON : SHARED; b.kind = on ? kind : undefined; } };
    indoorView.near = () => this.near;
    indoorView.shadows = () => host.shadows();
    indoorView.door = (near, kind) => { this.near = near; if (kind) { this.kind = kind; this.rig?.ahead?.binds.prefer(kind); } };
    indoorView.arrive = () => {
      if (!host.housed() || this.drawn || this.stage < 0) return undefined;
      const a = this.rig?.ahead;
      return !a || !a.over || a.binds.owes(SOON) ? this.arrive() : undefined;
    };
  }

  before(dt: number) {
    const body = this.ctx.services.player?.character?.object as THREE.Object3D | undefined;
    if (body && (body !== this.body || (this.look -= dt) <= 0)) { this.body = body; this.look = 0.5; maskAhead(body); }
  }

  shown() { if (!this.drawn) { this.drawn = true; this.rig?.ahead?.binds.clear(); } }
  left() { this.drawn = false; this.calm = -3; }

  private open() {
    this.rig = this.host.rig();
    const a = this.rig?.ahead;
    if (!a) { this.stage = -1; return false; }
    a.binds.prefer(this.kind);
    this.b = new Builder(this.ctx, a);
    this.people = new People(this.ctx, a, this.b);
    this.host.soon?.();
    this.stage = 1;
    return true;
  }

  private learn() { this.host.bake(); this.rig!.ahead!.learn(); this.stage = this.rig!.ahead!.over ? 4 : 3; }

  private ready() {
    if (this.stage >= 2 || this.stage < 0) return;
    try { if (this.stage > 0 || this.open()) this.learn(); } catch (e) { console.warn('[inlight] could not prepare ahead', e); this.stage = -1; }
  }

  tick(dt: number) {
    if (this.stage < 0) return;
    const c = this.ctx, P = c.services.player, r: N = c.renderer;
    if (!P || P.mode !== 'foot' || P.vehicle || c.state?.paused || r._precompilationState || r._isDeviceLost || startupFor(c).pending) return;
    if ((this.calm += dt) < (this.near ? CALM_NEAR : CALM)) return;
    const yaw = P.cameraYaw ?? 0, moving = (P.velocity?.lengthSq() ?? 0) > 0.25 || Math.abs(yaw - this.yaw) > 0.002;
    this.yaw = yaw; this.still = moving ? 0 : this.still + dt;
    try {
      const still = this.still > 0.5;
      this.rig?.ahead?.binds.tick(still);
      if (this.stage === 0) this.open();
      else if (this.stage === 1) this.learn();
      else if (this.stage === 3) { if (this.rig!.prepare(still)) { this.rig!.sleep(); this.stage = 4; } }
      else if (this.people!.tick(still, this.near)) this.rig!.sleep();
    } catch (e) { console.warn('[inlight] could not prepare ahead', e); this.stage = -1; }
  }

  private async arrive() {
    const t0 = performance.now();
    try {
      this.ready();
      const a = this.rig?.ahead;
      if (!a?.view || !this.b) return;
      a.stats.arrivals++;
      while (!a.over && performance.now() - t0 < ARRIVAL) { this.rig!.prepare(true, TURN); await pause(); }
      if (a.over) this.stage = 4;
      a.stats.arriveMs += performance.now() - t0;
      await a.binds.drain(SOON);
    } catch (e) { console.warn('[inlight] could not prepare on arrival', e); }
  }
}
