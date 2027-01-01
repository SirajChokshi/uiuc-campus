import * as THREE from 'three/webgpu';
import type { Physics } from './physics.ts';
import type { Ctx } from './types.ts';

export interface Span { calls: number; total: number; max: number }
export interface Hitch { frame: number; ms: number; top: [string, number][] }

type Hook = (dt: number) => void;

const now = () => performance.now();
const r3 = (v: number) => Math.round(v * 1000) / 1000;
const mb = (b: number) => Math.round(b / 104857.6) / 10;

type AnyRenderer = THREE.WebGPURenderer & { _pipelines?: { caches: Map<unknown, unknown> }; _objects?: { _renderObjects: Set<{ object: THREE.Object3D; scene?: THREE.Object3D; camera?: THREE.Camera; getBindings(): { bindings: { texture?: THREE.Texture }[] }[] }> } };
type AnyInfo = { update(o: THREE.Object3D, n: number, i: number): void; currentCall?: { scene?: THREE.Object3D; camera?: THREE.Camera } | null; memoryMap?: WeakMap<object, { size: number }> };

function stackOwner() {
  const E = Error as { stackTraceLimit?: number }, lim = E.stackTraceLimit;
  E.stackTraceLimit = 20;
  const m = /\/src\/modules\/([^/]+)\//.exec(new Error().stack ?? '');
  E.stackTraceLimit = lim;
  return m?.[1];
}

export class Perf {
  readonly boot = new Map<string, Span & { wall?: number }>();
  private spans = new Map<string, Span>();
  private cur = new Map<string, number>();
  private frames: number[] = [];
  private hitches: Hitch[] = [];
  private draws: number[] = [];
  private t0 = now();
  private tBoot = this.t0;
  owner = 'core';
  booting = true;
  private owners = new WeakMap<THREE.Object3D, string>();
  private byGeometry = new Map<THREE.BufferGeometry, string>();
  private ctx?: Ctx;
  private perOwner: Map<string, { calls: number; triangles: number; shadowCalls: number; shadowTriangles: number }> | null = null;

  constructor() {
    const self = this, proto = THREE.Object3D.prototype, add = proto.add;
    proto.add = function (...objs: THREE.Object3D[]) {
      if (this.parent === null && (this as THREE.Scene).isScene) {
        if (!self.owners.has(objs[0])) { const w = stackOwner() ?? self.owner; for (const o of objs) if (!self.owners.has(o)) self.owners.set(o, w); }
      } else if (this.parent === null && !self.owners.has(this)) self.owners.set(this, self.booting || self.owner === 'core' ? stackOwner() ?? self.owner : self.owner);
      else if (self.booting && !self.owners.has(this) && self.owner === 'core') { const w = stackOwner(); if (w) self.owners.set(this, w); }
      return add.apply(this, objs);
    };
  }

  add(name: string, ms: number) {
    const map = this.booting ? this.boot : this.spans;
    let s = map.get(name);
    if (!s) map.set(name, (s = { calls: 0, total: 0, max: 0 }));
    s.calls++; s.total += ms; if (ms > s.max) s.max = ms;
    if (!this.booting) this.cur.set(name, (this.cur.get(name) ?? 0) + ms);
  }

  mark(name: string) { const t = now(); this.add(`core.${name}`, t - this.t0); this.t0 = t; }

  private nested = 0;

  child(name: string, ms: number, prev: string) { this.add(name, ms); this.nested += ms; this.owner = prev; }

  time<T>(owner: string, name: string, f: () => T): T {
    const prev = this.owner, n0 = this.nested, t = now();
    this.owner = owner;
    try { return f(); } finally {
      const ms = now() - t;
      this.add(name, ms - (this.nested - n0));
      this.nested = n0 + ms;
      this.owner = prev;
    }
  }

  async phase(owner: string, name: string, f: () => void | Promise<void>) {
    const t = now();
    this.owner = owner;
    const r = f();
    this.add(name, now() - t);
    await r;
    this.boot.get(name)!.wall = now() - t;
    this.owner = 'core';
    this.t0 = now();
  }

  wrap<A extends unknown[]>(owner: string, name: string, f: (...a: A) => void) {
    return (...a: A) => this.time(owner, name, () => f(...a));
  }

  attach(ctx: Ctx) {
    this.ctx = ctx;
    const p: Physics = ctx.physics;

    const wrappers = new WeakMap<Hook, Hook>(), timed = new WeakSet<Hook>();
    const held = (f: Hook) => wrappers.get(f) ?? f;
    for (const set of [p.beforeStep, p.afterStep]) {
      const add = set.add.bind(set), del = set.delete.bind(set), has = set.has.bind(set);
      set.add = (f) => {
        if (timed.has(f)) return add(f);
        let w = wrappers.get(f);
        if (!w) { w = this.wrap(this.owner, `${this.owner}.physics`, f); wrappers.set(f, w); timed.add(w); }
        return add(w);
      };
      set.delete = (f) => del(held(f));
      set.has = (f) => has(held(f));
    }
    const on = ctx.events.on.bind(ctx.events);
    ctx.events.on = (name, fn) => on(name, this.wrap(this.owner, `${this.owner}.events`, fn));
    const scene = ctx.scene, umw = scene.updateMatrixWorld.bind(scene);
    scene.updateMatrixWorld = (force?: boolean) => {
      const t = now(); umw(force);
      const ms = now() - t;
      this.matrixMs += ms;
      if (!this.drawing) this.add('core.matrices', ms);
    };
    const info = ctx.renderer.info as unknown as AnyInfo, update = info.update.bind(info);
    info.update = (o, n, i) => {
      if (this.perOwner) {
        const call = info.currentCall, inScene = call?.scene === scene;
        const k = !inScene ? 'render' : o.parent ? this.ownerOf(o) : this.byGeometry.get((o as THREE.Mesh).geometry) ?? 'core';
        let e = this.perOwner.get(k);
        if (!e) this.perOwner.set(k, (e = { calls: 0, triangles: 0, shadowCalls: 0, shadowTriangles: 0 }));
        const tris = (o as THREE.Mesh).isMesh ? (n * i) / 3 : 0;
        e.calls++; e.triangles += tris;
        if (inScene && call?.camera !== ctx.camera) { e.shadowCalls++; e.shadowTriangles += tris; }
      }
      update(o, n, i);
    };
  }

  private matrixMs = 0;
  private drawing = false;
  private drawMs = 0;

  draw(f: () => void) {
    const t = now();
    this.matrixMs = 0; this.drawing = true;
    try { f(); } finally { this.drawing = false; }
    this.drawMs = now() - t;
    if (this.booting) { this.add('core.firstFrame', this.drawMs); return; }
    for (const [k, v] of [['core.render', this.drawMs - this.matrixMs], ['core.matrices', this.matrixMs]] as const) {
      let s = this.spans.get(k);
      if (!s) this.spans.set(k, (s = { calls: 0, total: 0, max: 0 }));
      s.calls++; s.total += v; s.max = Math.max(s.max, v);
    }
    this.draws.push(this.drawMs);
  }

  ready() { this.boot.set('total', { calls: 1, total: now() - this.tBoot, max: now() - this.tBoot, wall: now() }); this.booting = false; }

  holdFrames = false;
  private held = 0;
  endTick(ms: number) { if (this.holdFrames) this.held += ms; else this.endFrame(ms); }

  endFrame(ms = this.held + (this.cur.get('background') ?? 0)) {
    this.held = 0;
    const total = ms;
    if (this.hitches.length < 10 || total > this.hitches[this.hitches.length - 1].ms) {
      const top = [...this.cur].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]): [string, number] => [k, r3(v)]);
      this.hitches.push({ frame: this.frames.length, ms: r3(total), top });
      this.hitches.sort((a, b) => b.ms - a.ms);
      this.hitches.length = Math.min(10, this.hitches.length);
    }
    this.frames.push(total);
    this.cur.clear();
  }

  ownerOf(o: THREE.Object3D): string {
    let found = 'core', root = false;
    for (let n: THREE.Object3D | null = o; n?.parent; n = n.parent) {
      const w = this.owners.get(n);
      if (w && w !== 'core' && !(root && n.parent.parent === null)) { found = w; root = true; }
    }
    return found;
  }
  own(o: THREE.Object3D, owner: string) { this.owners.set(o, owner); }

  reset() { this.spans.clear(); this.cur.clear(); this.frames = []; this.hitches = []; this.draws = []; }

  bootReport() { return Object.fromEntries([...this.boot].map(([k, s]) => [k, { calls: s.calls, total: r3(s.total), max: r3(s.max), ...(s.wall !== undefined && { wall: r3(s.wall) }) }])); }

  report() {
    const dist = (a: number[]) => {
      const s = [...a].sort((x, y) => x - y), at = (q: number) => r3(s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0);
      return { n: s.length, avg: r3(s.reduce((x, y) => x + y, 0) / (s.length || 1)), p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
    };
    const spans = Object.fromEntries([...this.spans].map(([k, s]) => {
      const per = k === 'core.render' || k === 'core.matrices' ? this.draws.length : this.frames.length;
      return [k, { calls: s.calls, perFrame: r3(s.total / (per || 1)), total: r3(s.total), max: r3(s.max) }];
    }));
    return { frame: dist(this.frames), over16: this.frames.filter((f) => f > 16.7).length, draw: dist(this.draws), spans, hitches: this.hitches };
  }

  breakdown(draw: () => void) {
    this.byGeometry.clear();
    this.ctx!.scene.traverse((o) => { const g = (o as THREE.Mesh).geometry; if (g && !this.byGeometry.has(g)) this.byGeometry.set(g, this.ownerOf(o)); });
    this.perOwner = new Map();
    try { draw(); return Object.fromEntries(this.perOwner); } finally { this.perOwner = null; this.byGeometry.clear(); }
  }

  resources() {
    const { renderer, scene, physics } = this.ctx!;
    const m = renderer.info.memory as unknown as Record<string, number>;
    const seen = new Set<unknown>();
    const mods: Record<string, { objects: number; meshes: number; materials: number; geoMB: number; texMB: number }> = {};
    const attr = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined) => {
      const arr = a?.array?.buffer;
      if (!arr || seen.has(arr)) return 0;
      seen.add(arr);
      return arr.byteLength;
    };
    scene.traverse((o) => {
      if (o === scene) return;
      const e = (mods[this.ownerOf(o)] ??= { objects: 0, meshes: 0, materials: 0, geoMB: 0, texMB: 0 });
      e.objects++;
      const mesh = o as THREE.InstancedMesh, g = mesh.geometry;
      if (!g?.attributes) return;
      e.meshes++;
      let gb = attr(g.index) + attr(mesh.instanceMatrix) + attr(mesh.instanceColor);
      for (const k in g.attributes) gb += attr(g.attributes[k]);
      e.geoMB += gb / 1048576;
      for (const mat of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) {
        if (!mat || seen.has(mat)) continue;
        seen.add(mat); e.materials++;
      }
    });
    const mem = (renderer.info as unknown as AnyInfo).memoryMap, users = new Map<THREE.Texture, string>();
    for (const ro of (renderer as AnyRenderer)._objects?._renderObjects ?? []) {
      if (ro.scene === scene && ro.camera !== this.ctx!.camera) continue;
      const who = ro.scene === scene ? this.ownerOf(ro.object) : 'render';
      try {
        for (const bg of ro.getBindings()) for (const { texture: t } of bg.bindings) {
          if (!t) continue;
          const u = users.get(t);
          if (who === 'core') continue;
          users.set(t, t.isRenderTargetTexture || (t as THREE.DepthTexture).isDepthTexture || t === scene.environment ? 'render' : !u || u === who ? who : 'shared');
        }
      } catch {   }
    }
    for (const [t, who] of users) {
      const size = mem?.get(t)?.size;
      if (size) (mods[who] ??= { objects: 0, meshes: 0, materials: 0, geoMB: 0, texMB: 0 }).texMB += size / 1048576;
    }
    for (const e of Object.values(mods)) { e.geoMB = Math.round(e.geoMB * 10) / 10; e.texMB = Math.round(e.texMB * 10) / 10; }
    const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
    return {
      programs: m.programs, programKB: Math.round(m.programsSize / 1024), pipelines: (renderer as AnyRenderer)._pipelines?.caches.size ?? 0,
      geometries: m.geometries, geoMB: mb(m.attributesSize + m.indexAttributesSize + m.storageAttributesSize),
      textures: m.textures, texMB: mb(m.texturesSize), uniformMB: mb(m.uniformBuffersSize), gpuMB: mb(m.total), heapMB: mb(heap),
      colliders: physics.world.colliders.len(), bodies: physics.world.bodies.len(),
      modules: mods,
    };
  }

  overlay() {
    const el = document.createElement('pre');
    el.style.cssText = 'position:fixed;right:8px;top:40px;margin:0;padding:6px 8px;background:#000b;color:#cfe;font:11px/1.3 monospace;z-index:9999;pointer-events:none';
    document.body.append(el);
    setInterval(() => {
      const r = this.report(), info = this.ctx!.renderer.info;
      const top = Object.entries(r.spans).sort((a, b) => b[1].perFrame - a[1].perFrame).slice(0, 12);
      el.textContent = [`tick ${r.frame.avg.toFixed(1)}ms p99 ${r.frame.p99.toFixed(1)}  draw ${r.draw.avg.toFixed(1)}ms`,
        `${info.render.drawCalls} calls ${(info.render.triangles / 1e6).toFixed(2)}M tris ${this.ctx!.canvas.width}x${this.ctx!.canvas.height}`,
        ...top.map(([k, s]) => `${s.perFrame.toFixed(2).padStart(6)} (max ${s.max.toFixed(1)}) ${k}`)].join('\n');
      this.reset();
    }, 2000);
  }
}
