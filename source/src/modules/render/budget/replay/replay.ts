import * as THREE from 'three/webgpu';
import type { N } from '../../tsl.ts';
import { Audit } from './audit.ts';
import { Batch } from './batch.ts';
import { copyDesc, Group, Shared, Slot, Stored, Tex, Uniforms } from './bindings.ts';

const W: N = THREE;
const NodeP: N = W.Node.prototype, ObjP: N = THREE.Object3D.prototype, GroupP: N = W.UniformGroupNode?.prototype;
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const plainRef = (n: N) => n.updateReference === NodeP.updateReference;
const REFUSED = Symbol('refused');

class Step {
  n: N; map: N; each: boolean;
  constructor(n: N, map: N = null, each = false) { this.n = n; this.map = map; this.each = each; }
}

export class Pass {
  o: N; cam: N; t: N; depth: number;
  ro: N; rc: N; m: N; version: number;
  alive = true; dropped = false;
  state: N; slot: N; pipeOf: N; pipe: N;
  desc: N; color: N; w = 0; h = 0;
  texs: N[] = []; gpus: N[] = []; vers: number[] = [];
  home: N; base: N;
  clear = [0, 0, 0, 0, 0, 0];
  env = 0; node = 0; nodeVersion = 0;
  groups: Group[] = [];
  vbs: N[] = []; attrs: N[] = []; attrVers: number[] = [];
  count = 0; inst = 0; first = 0; geo: N;
  before: Step[] = []; update: Step[] = [];
  constructor(o: N, cam: N, t: N, depth: number, ro: N) {
    this.o = o; this.cam = cam; this.t = t; this.depth = depth; this.ro = ro; this.rc = ro.context; this.m = ro.material; this.version = ro.material.version;
  }
}

type Entry = Pass | { [REFUSED]: true; o: N; t: N; depth: number; version: number };

export class Replay {
  readonly stats = { replayed: 0, recorded: 0, passed: 0, refused: 0, slots: 0, frames: 0 };
  audit: Audit | null = null;
  readonly batch: Batch;
  readonly r: N; readonly be: N;
  private nodes: N; private nf: N; private binds: N;
  private stock: N;
  private seen: N[];
  private table = new WeakMap<object, Entry[]>();
  private shared = new WeakMap<object, Shared>();
  private owed: Shared[] = [];
  private active = false;
  private env = NaN; private envOf: N = null;
  private size = new THREE.Vector2();

  static attach(renderer: THREE.WebGPURenderer): Replay | null {
    const r: N = renderer, be = r?.backend;
    if (be?.isWebGPUBackend !== true || !be.device?.queue || be.compatibilityMode || !GroupP) return null;
    const fns = [r._renderScene, r._nodes?.nodeFrame?._getMaps, r._nodes?.getCacheKey, r._bindings?._update, r._pipelines?.isReady,
      be.bindingUtils?.createBindGroup, be.textureUtils?.generateMipmaps, be.updateBinding];
    if (fns.some((f) => typeof f !== 'function') || !(r._objects?._renderObjects instanceof Set) || typeof r._callDepth !== 'number') return null;
    return new Replay(r);
  }

  private constructor(r: N) {
    this.r = r; this.be = r.backend; this.nodes = r._nodes; this.nf = r._nodes.nodeFrame; this.binds = r._bindings;
    this.batch = new Batch(this.be.device);
    const stock = (this.stock = r._renderScene), self = this;
    r._renderScene = function (o: N, cam: N, fb?: boolean) {
      if (!self.active) return stock.call(r, o, cam, fb);
      if (o.isQuadMesh === true && fb !== false) return self.draw(o, cam, fb);
      return self.through(o, cam, fb);
    };
    this.seen = [this.be.beginRender, this.be.finishRender, this.be.draw, this.nodes.updateBefore, r._inspector];
    const compute = r.compute;
    if (typeof compute === 'function') r.compute = function (...a: N[]) { if (self.owed.length) self.settle(); return compute.apply(r, a); };
  }

  private settle() {
    if (!this.owed.length) return;
    this.batch.flush();
    this.pay();
  }

  check(on = true) {
    if (!on) { const a = this.audit; this.audit = null; return a; }
    return (this.audit ??= new Audit(this));
  }

  run(draw: () => void) {
    const r = this.r, be = this.be, s = this.seen, pool = be.timestampQueryPool;
    if (this.active || be.beginRender !== s[0] || be.finishRender !== s[1] || be.draw !== s[2] || this.nodes.updateBefore !== s[3] || r._inspector !== s[4] ||
      (pool && pool.timers?.size !== 0) || r._isDeviceLost || r._precompilationState !== null || r._outputRenderTarget !== null || r.xr.isPresenting || r._callDepth !== -1) { draw(); return; }
    this.active = true; this.envOf = null; this.stats.frames++;
    try { draw(); } finally {
      this.active = false;
      this.batch.flush();
      if (this.owed.length) this.pay();
    }
  }

  private through(o: N, cam: N, fb: boolean | undefined) {
    this.batch.flush();
    if (this.owed.length) this.pay();
    this.active = false;
    try { return this.stock.call(this.r, o, cam, fb); } finally { this.active = true; }
  }

  private pay() {
    for (const s of this.owed) {
      s.owed = false;
      if (this.be.has(s.b) && s.b._buffer) { const a = s.b._buffer; this.batch.send(this.be.get(s.b).buffer, a, 0, a.length); }
    }
    this.owed.length = 0;
  }

  private draw(o: N, cam: N, fb: boolean | undefined) {
    const r = this.r, t = r._renderTarget, depth = r._callDepth + 1;
    let list = this.table.get(o.material);
    if (list === undefined) this.table.set(o.material, (list = []));
    let i = 0;
    for (; i < list.length; i++) { const e = list[i]; if (e.t === t && e.o === o && e.depth === depth) break; }
    const e = list[i];
    if (e !== undefined) {
      if (e instanceof Pass) {
        if (e.cam === cam && this.holds(e)) return this.replay(e, fb);
        this.drop(e);
      } else if (e.version === o.material.version) { this.stats.passed++; return this.inside(o, cam, fb); }
    }
    return this.record(list, i, o, cam, t, depth, fb);
  }

  private inside(o: N, cam: N, fb: boolean | undefined) {
    this.batch.flush();
    if (this.owed.length) this.pay();
    return this.stock.call(this.r, o, cam, fb);
  }

  private record(list: Entry[], i: number, o: N, cam: N, t: N, depth: number, fb: boolean | undefined) {
    const be = this.be, draw = be.draw, s = this.seen;
    let got: Pass | null = null, n = 0, odd = false;
    const spy = (ro: N, info: N) => {
      if (ro.object === o && this.r._callDepth === depth) {
        n++;
        got = this.capture(o, cam, t, depth, ro);
        if (got === null) odd = true;
      }
      return draw.call(be, ro, info);
    };
    be.draw = s[2] = spy;
    let out: N;
    try { out = this.inside(o, cam, fb); } finally { if (be.draw === spy) be.draw = draw; s[2] = draw; }
    const p = got as Pass | null;
    if (p && (n > 1 || !this.holds(p))) { this.drop(p); odd = true; }
    if (odd) { list[i] = { [REFUSED]: true, o, t, depth, version: o.material.version }; this.stats.refused++; }
    else if (p) { list[i] = p; this.stats.recorded++; }
    else if (i < list.length) list.splice(i, 1);
    this.stats.passed++;
    return out;
  }

  private envKey(ro: N) {
    if (this.envOf !== ro.lightsNode) {
      const nf = this.nf, was = nf.renderId;
      nf.renderId = ++this.r.info.calls;
      this.env = this.nodes.getCacheKey(ro.scene, ro.lightsNode);
      nf.renderId = was; this.envOf = ro.lightsNode;
    }
    return this.env;
  }

  private capture(o: N, cam: N, t: N, depth: number, ro: N): Pass | null {
    const r = this.r, be = this.be, rc = ro.context, m = ro.material, st = ro._nodeBuilderState, nf = this.nf;
    const d = be.get(rc), desc = d.descriptor, scene = ro.scene;
    if (!st || !desc || o.material !== m || m.isNodeMaterial !== true || ro.bundle || ro.group || cam !== o.camera) return null;
    if (st.updateAfterNodes.length || st.nodeAttributes?.some((a: N) => a.node) || ro.getIndex() !== null || ro.getIndirect() !== null) return null;
    if (o.onBeforeRender !== ObjP.onBeforeRender || o.onAfterRender !== ObjP.onAfterRender || o.children.length || o.matrixWorld.determinantAffine() < 0) return null;
    if (scene.background !== null || scene.backgroundNode || scene.overrideMaterial !== null) return null;
    if (rc.viewport || rc.scissor || rc.stencil || rc.mrt || rc.occlusionQueryCount || rc.activeCubeFace || rc.activeMipmapLevel || desc.timestampWrites) return null;
    if (m.blending === THREE.CustomBlending || m.wireframe || (m.transparent && m.side === THREE.DoubleSide) || m.transmission > 0) return null;
    if (ro._monitor?.hasNode !== true && ro._monitor?.hasAnimation !== true) return null;
    const slot = r._pipelines.get(ro), state = be.get(ro);
    if (!slot.pipeline || slot.pipeline !== ro.pipeline || state.material !== m || be.get(ro.pipeline).error || ro.version !== m.version || ro.needsUpdate) return null;
    const params = ro.getDrawParameters();
    if (!params) return null;

    const p = new Pass(o, cam, t, depth, ro);
    if (t !== null) {
      if (rc.renderTarget !== t || t.samples > 0 || t.isCubeRenderTarget || t.isRenderTarget3D || t.isXRRenderTarget || t.multiview || t.depth > 1) return null;
      const home = be.get(t), base = home.descriptors?.[rc.getCacheKey()];
      if (!base || base.descriptor !== desc) return null;
      p.home = home; p.base = base;
      for (const x of t.depthBuffer ? [...t.textures, rc.depthTexture] : t.textures) {
        const g = be.get(x);
        if (!g.texture || g.externalTexture || g.msaaTexture) return null;
        p.texs.push(x); p.gpus.push(g.texture); p.vers.push(x.version);
      }
    } else {
      if (rc.textures !== null || r.needsFrameBufferTarget || desc.colorAttachments[0].resolveTarget) return null;
      p.home = be.get(r._canvasTarget); p.base = desc;
      if (p.home.descriptor !== desc) return null;
    }
    p.w = rc.width; p.h = rc.height;
    p.desc = copyDesc(desc); p.color = p.desc.colorAttachments[0];
    const c = r._clearColor;
    p.clear = [c.r, c.g, c.b, c.a, r._clearDepth, clearBits(r)];
    p.slot = slot; p.state = state; p.pipeOf = ro.pipeline; p.pipe = be.get(ro.pipeline).pipeline;
    p.env = this.nodes.getCacheKey(scene, ro.lightsNode); p.node = r.contextNode.id; p.nodeVersion = r.contextNode.version;
    p.geo = o.geometry;
    p.count = params.vertexCount; p.inst = params.instanceCount; p.first = params.firstVertex;
    for (const v of ro.getVertexBuffers()) {
      if (v.usage === THREE.DynamicDrawUsage || !be.get(v).buffer) return null;
      p.vbs.push(be.get(v).buffer); p.attrs.push(v); p.attrVers.push(v.version);
    }

    for (const n of st.updateBeforeNodes) {
      if (n.isOutputTextureNode || n.isViewportDepthNode) return null;
      const fixed = n.getUpdateBeforeType === NodeP.getUpdateBeforeType && n.updateBeforeType === 'frame' && plainRef(n);
      p.before.push(new Step(n, fixed ? nf._getMaps(nf.updateBeforeMap, n) : null));
    }
    const once = new Set<N>();
    for (const n of st.updateNodes) {
      if (n.getUpdateType !== NodeP.getUpdateType) return null;
      const k = n.updateType;
      if (Object.getPrototypeOf(n) === GroupP && !own(n, 'update')) continue;
      if (k === 'object') p.update.push(new Step(n, null, true));
      else if (k === 'render' && plainRef(n)) { if (!once.has(n)) { once.add(n); p.update.push(new Step(n, null, true)); } }
      else if (k === 'frame' && plainRef(n)) p.update.push(new Step(n, nf._getMaps(nf.updateMap, n)));
      else p.update.push(new Step(n));
    }

    const groups: Group[] = [];
    for (const bg of ro.getBindings()) {
      const g = new Group(bg, be.get(bg));
      if (!g.data.group) return null;
      for (const b of bg.bindings) {
        const k = b.groupNode?.updateType;
        if (k !== 'object' && !(k === 'render' && st.updateNodes.includes(b.groupNode))) return null;
        if (b.isStorageBuffer) {
          const a = b.attribute;
          if (!a || a.isIndirectStorageBufferAttribute || a.usage === THREE.DynamicDrawUsage || !r._attributes.has(a)) return null;
          g.stored.push(new Stored(b, be.get(b), a, r._attributes.get(a)));
        } else if (b.isNodeUniformsGroup) {
          if (g.uniforms || !Uniforms.fits(b)) return null;
          g.uniforms = new Uniforms(this.share(b));
        } else if (b.isUniformBuffer) {
          g.arrays.push(this.share(b));
        } else if (b.isSampler && b.textureNode) {
          const x = b._texture;
          if (!x || b.store || !plainTex(x) || x.isVideoTexture || x.isExternalTexture || be.get(x).externalTexture !== undefined) return null;
          const twin = g.tex.find((y) => y.twin === null && y.b.textureNode === b.textureNode);
          if (twin) twin.twin = b; else g.tex.push(new Tex(b));
        } else return null;
      }
      groups.push(g);
    }
    p.groups = groups;
    for (const g of groups) if (g.uniforms) g.uniforms.of.users++;
    let users: Set<Pass> | undefined = ro._replayed;
    if (!users) {
      const all = (users = ro._replayed = new Set<Pass>()), gone = ro.onDispose;
      const self = this;
      ro.onDispose = () => { for (const q of [...all]) self.drop(q); gone(); };
    }
    users.add(p);
    return p;
  }

  private share(b: N) {
    let s = this.shared.get(b);
    if (!s) this.shared.set(b, (s = new Shared(b)));
    return s;
  }

  private drop(p: Pass) {
    if (p.dropped) return;
    p.dropped = true; p.alive = false;
    p.ro._replayed?.delete(p);
    for (const g of p.groups) {
      const u = g.uniforms;
      if (!u) continue;
      u.of.users--;
      if (u.slot) { u.slot.gpu.destroy(); u.slot = null; }
    }
  }

  private holds(p: Pass) {
    const r = this.r, m = p.m, o = p.o, t = p.t, ro = p.ro;
    if (!p.alive || m.version !== p.version || o.visible === false || m.visible === false) return false;
    if (o.children.length !== 0 || o.geometry !== p.geo) return false;
    if (r._mrt !== null || r._activeCubeFace !== 0 || r._activeMipmapLevel !== 0 || r._renderObjectFunction !== null || r.opaque !== true || r.transparent !== true) return false;
    const C = r.contextNode;
    if (C.id !== p.node || C.version !== p.nodeVersion || this.envKey(ro) !== p.env) return false;
    const c = r._clearColor, k = p.clear;
    if (c.r !== k[0] || c.g !== k[1] || c.b !== k[2] || c.a !== k[3] || r._clearDepth !== k[4] || clearBits(r) !== k[5]) return false;
    if (t !== null) {
      if (t.width !== p.w || t.height !== p.h || t.samples !== 0 || t.scissorTest || t.textures[0] !== p.texs[0]) return false;
      const v = t.viewport;
      if (v.x !== 0 || v.y !== 0 || v.z !== p.w || v.w !== p.h) return false;
      if (!this.intact(p)) return false;
    } else {
      const ct = r._canvasTarget, v = ct._viewport;
      if (p.home.descriptor !== p.base || ct._scissorTest) return false;
      const s = r.getDrawingBufferSize(this.size);
      if (s.x !== p.w || s.y !== p.h || v.x !== 0 || v.y !== 0 || Math.floor(v.z * ct._pixelRatio) !== p.w || Math.floor(v.w * ct._pixelRatio) !== p.h) return false;
      if (r.needsFrameBufferTarget) return false;
    }
    const d = p.state;
    if (p.slot.pipeline !== p.pipeOf || d.transparent !== m.transparent || d.blending !== m.blending || d.premultipliedAlpha !== m.premultipliedAlpha ||
      d.colorWrite !== m.colorWrite || d.depthWrite !== m.depthWrite || d.depthTest !== m.depthTest || d.depthFunc !== m.depthFunc || d.side !== m.side ||
      d.alphaToCoverage !== m.alphaToCoverage || d.polygonOffset !== m.polygonOffset || d.blendSrc !== m.blendSrc || d.blendDst !== m.blendDst ||
      d.blendEquation !== m.blendEquation || d.blendSrcAlpha !== m.blendSrcAlpha || d.blendDstAlpha !== m.blendDstAlpha || d.blendEquationAlpha !== m.blendEquationAlpha) return false;
    const A = p.attrs;
    for (let i = 0; i < A.length; i++) if (A[i].version !== p.attrVers[i]) return false;
    return true;
  }

  private intact(p: Pass) {
    const X = p.texs, data = this.be.data;
    for (let i = 0; i < X.length; i++) {
      const x = X[i];
      if (x.version !== p.vers[i] || data.get(x)?.texture !== p.gpus[i]) return false;
    }
    return true;
  }

  private aim(ro: N) {
    const f = this.nf;
    f.renderer = ro.renderer; f.scene = ro.scene; f.object = ro.object; f.camera = ro.camera; f.material = ro.material; f.compute = null;
  }

  private replay(p: Pass, fb: boolean | undefined) {
    const r = this.r, nf = this.nf, info = r.info, ro = p.ro, rc = p.rc;
    const wasCtx = r._currentRenderContext, wasId = nf.renderId;
    const id = ++info.calls;
    r._callDepth++; r._currentRenderContext = rc; nf.renderId = id;
    try {
      const B = p.before;
      for (let i = 0; i < B.length; i++) {
        const s = B[i], map = s.map;
        if (map !== null) {
          if (map.frameId === nf.frameId) continue;
          this.aim(ro);
          const prev = map.frameId;
          map.frameId = nf.frameId;
          if (s.n.updateBefore(nf) === false) map.frameId = prev;
        } else { this.aim(ro); nf.updateBeforeNode(s.n); }
      }
      if (B.length !== 0 && (p.o.material !== p.m || !this.holds(p))) {
        r._callDepth--; r._currentRenderContext = wasCtx; nf.renderId = wasId;
        this.drop(p);
        this.stats.passed++;
        try { return this.without(p, () => this.inside(p.o, p.cam, fb)); } finally { r._callDepth++; r._currentRenderContext = rc; nf.renderId = id; }
      }
      info.render.calls++; info.render.frameCalls++;
      if (this.audit !== null) {
        const snap = this.audit.before(p, () => this.refresh(p));
        r._callDepth--; r._currentRenderContext = wasCtx; nf.renderId = wasId;
        try { return this.without(p, () => this.audit!.after(p, snap, () => this.inside(p.o, p.cam, fb))); } finally { r._callDepth++; r._currentRenderContext = rc; nf.renderId = id; }
      }
      this.batch.room();
      this.refresh(p);
      this.encode(p);
      info.update(p.o, p.count, p.inst);
      this.stats.replayed++;
      return rc;
    } finally {
      r._callDepth--; r._currentRenderContext = wasCtx; nf.renderId = wasId;
    }
  }

  private without(p: Pass, f: () => N) {
    const N_ = this.nodes, was = N_.updateBefore, had = own(N_, 'updateBefore'), s = this.seen, kept = s[3], depth = p.depth, r = this.r;
    const skip = function (ro: N) { if (ro.object === p.o && r._callDepth === depth) return; return was.call(N_, ro); };
    N_.updateBefore = s[3] = skip;
    try { return f(); } finally { s[3] = kept; if (N_.updateBefore === skip) { if (had) N_.updateBefore = was; else delete N_.updateBefore; } }
  }

  private refresh(p: Pass) {
    const nf = this.nf, U = p.update, G = p.groups;
    if (U.length !== 0) {
      this.aim(p.ro);
      for (let i = 0; i < U.length; i++) {
        const s = U[i], map = s.map;
        if (s.each) { s.n.updateReference(nf); s.n.update(nf); }
        else if (map !== null) { if (map.frameId !== nf.frameId && s.n.update(nf) !== false) map.frameId = nf.frameId; }
        else nf.updateNode(s.n);
      }
    }
    for (let i = 0; i < G.length; i++) this.bind(p, G[i]);
  }

  private bind(p: Pass, g: Group) {
    const X = g.tex, S = g.stored, batch = this.batch, u = g.uniforms;
    let moved = false, quiet = true;
    for (let i = 0; i < X.length; i++) {
      const x = X[i], v = x.from[x.key], b = x.b, c = x.twin;
      if (b._texture !== v || b.version !== v.version || (c !== null && (c._texture !== v || c.version !== v.version))) {
        moved = true;
        const d = this.binds.textures.data.get(v);
        if (d === undefined || d.initialized !== true || d.version !== v.version || !plainTex(v)) quiet = false;
      }
    }
    for (let i = 0; i < S.length; i++) {
      const s = S[i], a = s.b.attribute;
      if (a !== s.attr || a !== s.data.attribute || this.r._attributes.data.get(a) !== s.held || s.held.version !== a.version || s.held.generation !== s.data.generation) { moved = true; quiet = false; }
    }
    if (moved) {
      if (u !== null && u.of.batch === batch.id) quiet = false;
      for (let i = 0; i < g.arrays.length; i++) if (g.arrays[i].batch === batch.id) quiet = false;
      if (!quiet) batch.flush();
      if (u !== null && u.of.owed) { u.of.owed = false; this.owed.splice(this.owed.indexOf(u.of), 1); batch.send(this.be.get(u.b).buffer, u.words, 0, u.words.length); }
      for (const b of g.bg.bindings) if (b.groupNode.updateType !== 'object') b.groupNode.needsUpdate = true;
      batch.allow(true);
      try { this.binds._update(g.bg, p.ro._bindings); } finally { batch.allow(false); }
      for (const s of S) { s.attr = s.b.attribute; s.held = this.r._attributes.get(s.attr); }
    } else {
      if (u !== null && u.sync()) {
        const of = u.of;
        if (of.users > 1) { if (!of.owed) { of.owed = true; this.owed.push(of); } }
        else if (!of.owed) {
          if (of.batch === batch.id) batch.flush();
          batch.send(this.be.get(u.b).buffer, u.words, u.lo, u.hi - u.lo);
        }
      }
      for (let i = 0; i < g.arrays.length; i++) {
        const a = g.arrays[i], b = a.b;
        batch.allow(a.batch !== batch.id);
        try { this.be.updateBinding(b); } finally { batch.allow(false); }
        if (b.updateRanges.length > 0) b.clearUpdateRanges();
      }
    }
    if (u !== null) {
      if (u.of.users > 1 || u.slot !== null) this.own(g, u);
      else u.of.batch = batch.id;
    }
    for (let i = 0; i < g.arrays.length; i++) g.arrays[i].batch = batch.id;
  }

  private own(g: Group, u: Uniforms) {
    const batch = this.batch, be = this.be;
    const slot = (u.slot ??= (this.stats.slots++, new Slot(be.device, u.words)));
    if (slot.differs()) {
      if (slot.batch === batch.id) batch.flush();
      slot.sent.set(slot.now); slot.fresh = false;
      batch.send(slot.gpu, slot.sent, 0, slot.sent.length);
    }
    slot.batch = batch.id;
    const theirs = g.data.group;
    if (g.was === theirs) return;
    const cache = (g.own ??= new Map());
    let mine = cache.get(theirs);
    if (mine === undefined) {
      const d = be.get(u.b), keep = d.buffer;
      d.buffer = slot.gpu;
      try { mine = be.bindingUtils.createBindGroup(g.bg, g.data.layout.layoutGPU); } finally { d.buffer = keep; }
      if (cache.size >= 8) cache.clear();
      cache.set(theirs, mine);
    }
    g.was = theirs; g.mine = mine;
  }

  private encode(p: Pass) {
    const be = this.be;
    if (p.t === null) p.color.view = be.context.getCurrentTexture().createView();
    const enc = this.batch.encoder(), e = enc.beginRenderPass(p.desc);
    e.setPipeline(p.pipe);
    const G = p.groups;
    for (let i = 0; i < G.length; i++) { const g = G[i]; e.setBindGroup(i, g.mine !== null ? g.mine : g.data.group); }
    const V = p.vbs;
    for (let i = 0; i < V.length; i++) e.setVertexBuffer(i, V[i]);
    e.draw(p.count, p.inst, p.first, 0);
    e.end();
    if (p.t !== null) {
      const X = p.t.textures;
      for (let i = 0; i < X.length; i++) {
        if (X[i].generateMipmaps !== true || X[i].mipmapsAutoUpdate !== true) continue;
        this.batch.flush();
        be.textureUtils.generateMipmaps(X[i]);
      }
    }
  }
}

const plainTex = (x: N) => x.isStorageTexture !== true || x.mipmapsAutoUpdate !== true;

const clearBits = (r: N) => (r.autoClear ? 1 : 0) | (r.autoClearColor ? 2 : 0) | (r.autoClearDepth ? 4 : 0);
