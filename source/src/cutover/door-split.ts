import * as THREE from 'three/webgpu';
import { renderGroup } from 'three/tsl';
import type { Any } from './api.ts';
import { MASK_H, MASK_W, MOST, PLANES, ROW, SLABS, oblique, pixels, type Batch, type Cover, type Slab } from './door-geom.ts';
import { doorExt, type OverPass } from './door-ext.ts';
import { BACK, CLEAR, COMMON, COVER, FADE, GAIN, HEAD, HOLD, MERGE, STRAIGHTEN, open, through } from './door-wgsl.ts';



export const NEAR = 0, FAR = 1, BOTH = 2, TWICE = 3, NONE = 4;

const SRC = 1, DST = 2, BIND = 4, ATTACH = 16;
const FLOATS = HEAD * 4 + MOST * ROW + SLABS * 8;

interface Pipe { pipe: GPURenderPipeline; layout: GPUBindGroupLayout }

async function make(dev: GPUDevice, label: string, code: string, targets: (GPUColorTargetState | null)[], depth?: GPUTextureFormat): Promise<Pipe> {
  if (doorExt.wgsl && code.startsWith(COMMON)) code = doorExt.wgsl(COMMON) + code.slice(COMMON.length);
  const module = dev.createShaderModule({ label, code });
  const pipe = await dev.createRenderPipelineAsync({
    label, layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets },
    ...(depth && { depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: 'always' as const } }),
  });
  return { pipe, layout: pipe.getBindGroupLayout(0) };
}

const group = (dev: GPUDevice, p: Pipe, list: Any[], more = true) => dev.createBindGroup({ layout: p.layout, entries: [...list.map((r, binding) => ({ binding, resource: typeof r.mapAsync === 'function' ? { buffer: r } : r })), ...(more && doorExt.binds ? doorExt.binds() : [])] });

function run(enc: GPUCommandEncoder, desc: GPURenderPassDescriptor, p: Pipe, g: GPUBindGroup, rect?: number[]) {
  const e = enc.beginRenderPass(desc);
  e.setPipeline(p.pipe); e.setBindGroup(0, g);
  if (rect) e.setScissorRect(rect[0], rect[1], rect[2], rect[3]);
  e.draw(3); e.end();
}

export interface Plan {
  inside: boolean;
  count: number;
  cover: Cover;
  batches: Batch[];
  fill: boolean;
  gained: boolean;
  mask: boolean;
  keep?: readonly Slab[];
  over?: ((p: OverPass) => void) | null;
  where(o: Any, clear: boolean): number;
  trim?(items: Any[], clear: boolean, cover: Cover): void;
}

type Name = 'hold' | 'back' | 'open' | 'clear' | 'gain' | 'straighten' | 'merge' | 'cover';
type Rect = [number, number, number, number];
const EXTRA: Partial<Record<Name, number>> = { straighten: 1, merge: 1, cover: 2 };

export class Splitter {
  readonly U = new Float32Array(FLOATS);
  readonly table = this.U.subarray(HEAD * 4, HEAD * 4 + MOST * ROW);
  readonly stats = { split: 0, far: 0, near: 0, both: 0, skipped: 0, clipped: 0 };
  covered: { view: GPUTextureView; texture: GPUTexture; width: number; height: number } | null = null;
  ready = false;
  broken = false;
  private r: Any;
  private dev: GPUDevice;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private target: THREE.RenderTarget | null = null;
  private colors: GPUTextureFormat[] = [];
  private zf: GPUTextureFormat = 'depth24plus';
  private P!: Record<Name, Pipe>;
  private thru: Pipe | null = null;
  private bufs: GPUBuffer[] = [];
  private atlas!: GPUTexture;
  private atlasView!: GPUTextureView;
  private laid: (Uint8Array | undefined)[] = [];
  private K: Any = null;
  private plan: Plan | null = null;
  private stage = 0;
  private unhook: (() => void) | null = null;
  private near: Any[] = []; private far: Any[] = []; private both: Any[] = [];
  private farClear: Any[] = []; private rest: Any[] = []; private restTwice: Any[] = [];
  private job: Promise<void> | null = null;
  private inner: Promise<void> | null = null;
  private was = new THREE.Matrix4();

  static can(r: Any) {
    const be = r?.backend;
    return be?.isWebGPUBackend === true && !!be.device && typeof be._resetRenderContextData === 'function' && typeof r._renderObjects === 'function' && typeof r._renderLists?.get === 'function';
  }

  constructor(r: Any, scene: THREE.Scene, camera: THREE.PerspectiveCamera) { this.r = r; this.dev = r.backend.device; this.scene = scene; this.camera = camera; }

  prepare(target: THREE.RenderTarget): Promise<void> {
    if (this.job) return this.job;
    this.target = target;
    const be = this.r.backend, d = this.dev;
    this.colors = target.textures.map((t) => be.get(t).texture.format as GPUTextureFormat);
    this.zf = be.get(target.depthTexture).texture.format;
    this.bufs = Array.from({ length: PLANES + 2 }, () => d.createBuffer({ label: 'door', size: FLOATS * 4, usage: 0x48 }));
    this.atlas = d.createTexture({ label: 'door.mask', size: [MASK_W, MASK_H * MOST], format: 'r8unorm', usage: DST | BIND });
    this.atlasView = this.atlas.createView();
    const all = this.colors.map((format) => ({ format })), n = all.length, z = this.zf;
    const scale: GPUBlendComponent = { srcFactor: 'zero', dstFactor: 'src', operation: 'add' };
    const list: [Name, string, GPUColorTargetState[], GPUTextureFormat?][] = [
      ['hold', HOLD, [], z], ['back', BACK, [], z], ['open', open(n), all, z], ['clear', CLEAR, [], z],
      ['gain', GAIN, [{ format: this.colors[0], blend: { color: scale, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }]],
      ['straighten', STRAIGHTEN, [], z], ['merge', MERGE, [], z], ['cover', COVER, [{ format: 'rg8unorm' }]],
    ];
    return (this.job = Promise.all(list.map(([k, code, t, f]) => make(d, `door.${k}`, code, t, f))).then(async (made) => {
      this.P = Object.fromEntries(list.map(([k], i) => [k, made[i]])) as Record<Name, Pipe>;
      await this.warm(list.map(([, , t, f], i) => [made[i].pipe, t.map((x) => x.format), f]));
      this.ready = true;
    }).catch((e) => { this.broken = true; console.warn('[door] splitting is off', e); }));
  }

  private async warm(list: [GPURenderPipeline, GPUTextureFormat[], GPUTextureFormat?][]) {
    const d = this.dev, tex: GPUTexture[] = [], enc = d.createCommandEncoder({ label: 'door.warm' });
    const view = (format: GPUTextureFormat) => { const t = d.createTexture({ size: [1, 1], format, usage: ATTACH }); tex.push(t); return t.createView(); };
    for (const [p, cs, z] of list) {
      const e = enc.beginRenderPass({ colorAttachments: cs.map((f) => ({ view: view(f), loadOp: 'clear' as const, storeOp: 'discard' as const })), ...(z && { depthStencilAttachment: { view: view(z), depthLoadOp: 'clear' as const, depthStoreOp: 'discard' as const, depthClearValue: 1 } }) });
      e.setPipeline(p); e.end();
    }
    d.queue.submit([enc.finish()]);
    try { await d.queue.onSubmittedWorkDone(); } finally { for (const t of tex) t.destroy(); }
  }

  prepareInside(): Promise<void> {
    return (this.inner ??= this.job!.then(async () => {
      if (!this.ready) return;
      try {
        const p = await make(this.dev, 'door.through', through(this.colors.length), this.colors.map((format) => ({ format })), this.zf);
        await this.warm([[p.pipe, this.colors, this.zf]]);
        this.thru = p;
      } catch (e) { console.warn('[door] splitting from inside is off', e); }
    }));
  }
  get insideReady() { return !!this.thru; }

  mask(i: number, m: Uint8Array | undefined) {
    if (!m || this.laid[i] === m || m.length < MASK_W * MASK_H) return;
    this.laid[i] = m;
    this.dev.queue.writeTexture({ texture: this.atlas, origin: [0, i * MASK_H] }, m as Uint8Array<ArrayBuffer>, { bytesPerRow: MASK_W }, [MASK_W, MASK_H]);
  }

  fit(inside = false) {
    const t = this.target!, be = this.r.backend, d = this.dev;
    const tex: GPUTexture[] = t.textures.map((x) => be.get(x).texture), z: GPUTexture = be.get(t.depthTexture).texture;
    let K = this.K;
    if (!K || K.z !== z || tex.some((x, i) => x !== K.tex[i])) {
      this.free();
      const size = [z.width, z.height], own: GPUTexture[] = [];
      const mk = (label: string, format: GPUTextureFormat, usage = DST | BIND) => { const x = d.createTexture({ label, size, format, usage }); own.push(x); return x; };
      const kept = mk('door.kept', this.zf), kv = kept.createView();
      const zv = z.createView(), cv = tex.map((x) => x.createView());
      const load = cv.map((view) => ({ view, loadOp: 'load' as const, storeOp: 'store' as const }));
      K = this.K = {
        tex, z, kept, kv, cv, zv, own, mk, w: z.width, h: z.height, sets: [] as Any[],
        zOnly: { label: 'door.depth', colorAttachments: [], depthStencilAttachment: { view: zv, depthLoadOp: 'load', depthStoreOp: 'store' } },
        all: { label: 'door.open', colorAttachments: load, depthStencilAttachment: { view: zv, depthLoadOp: 'load', depthStoreOp: 'store' } },
        one: { label: 'door.gain', colorAttachments: [load[0]] },
        wipe: { label: 'door.wipe', colorAttachments: cv.map((view) => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })), depthStencilAttachment: { view: zv, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } },
      };
    }
    if (inside && !K.saved && this.thru) {
      K.saved = tex.map((x) => K.mk('door.street', x.format));
      K.savedZ = K.mk('door.street.depth', this.zf);
      K.gThru = group(d, this.thru, [this.bufs[0], K.kv, this.atlasView, ...K.saved.map((x: GPUTexture) => x.createView()), K.savedZ.createView()]);
    }
    return K;
  }

  private set(K: Any, i: number): Any {
    return (K.sets[i] ??= (() => {
      const src = [this.bufs[i], K.kv, this.atlasView], out: Any = { src, buf: this.bufs[i] };
      for (const k of Object.keys(this.P) as Name[]) if (!EXTRA[k]) out[k] = group(this.dev, this.P[k], src);
      return out;
    })());
  }
  private spare(K: Any, k: 'bent' | 'prior') { return (K[k] ??= (() => { const t = K.mk(`door.${k}`, this.zf); return { t, v: t.createView() }; })()); }

  private coverOf(K: Any) {
    if (K.M) return K.M;
    const t = K.mk('door.cover', 'rg8unorm', ATTACH | BIND), view = t.createView(), mid = K.mk('door.mid', this.zf), src = this.set(K, 0).src;
    return (K.M = { mid, out: { view, texture: t, width: K.w, height: K.h }, desc: { label: 'door.cover', colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] },
      g: group(this.dev, this.P.cover, [...src, mid.createView(), K.zv]), same: group(this.dev, this.P.cover, [...src, K.zv, K.zv]) });
  }

  get bytes() { const K = this.K; return K ? K.own.length * K.w * K.h * 4 : 0; }

  free() {
    this.covered = null;
    for (const x of this.K?.own ?? []) x.destroy();
    this.K = null;
  }

  begin(plan: Plan | null) {
    this.plan = plan; this.stage = 0; this.covered = null;
    if (!plan) return;
    this.hook();
    const cam = this.camera, W = cam.matrixWorld.elements, P = cam.projectionMatrix.elements, U = this.U;
    U[0] = -W[8]; U[1] = -W[9]; U[2] = -W[10]; U[3] = plan.count;
    U[4] = W[0] / P[0]; U[5] = W[1] / P[0]; U[6] = W[2] / P[0]; U[7] = -P[8];
    U[8] = W[4] / P[5]; U[9] = W[5] / P[5]; U[10] = W[6] / P[5]; U[11] = -P[9];
    U[12] = P[10]; U[13] = P[14]; U[14] = plan.fill ? 1 : 0; U[15] = plan.inside ? 1 : 0;
    const keep = plan.keep ?? [], m = Math.min(SLABS, keep.length);
    U[22] = m;
    for (let i = 0, k = HEAD * 4 + MOST * ROW; i < m; i++, k += 8) {
      const b = keep[i];
      U[k] = b.x - W[12]; U[k + 1] = b.y - W[13]; U[k + 2] = b.z - W[14]; U[k + 3] = b.w;
      U[k + 4] = b.ux; U[k + 5] = b.uz; U[k + 6] = b.h; U[k + 7] = b.half;
    }
  }
  backing(c: ArrayLike<number>) { this.U[16] = c[0]; this.U[17] = c[1]; this.U[18] = c[2]; }

  end() {
    this.plan = null; this.stage = 0;
    for (const l of [this.near, this.far, this.both, this.farClear, this.rest, this.restTwice]) l.length = 0;
  }

  detach() { this.end(); this.unhook?.(); this.unhook = null; this.free(); }

  private hook() {
    if (this.unhook) return;
    const r = this.r, list = r._renderObjects, { scene, camera } = this;
    let on = true;
    const hook = (items: Any[], cam: Any, s: Any, lights: Any, pass: Any = null) => {
      const plan = this.plan;
      if (!on || !plan || s !== scene || cam !== camera || s.overrideMaterial || r._precompilationState != null || r._currentRenderBundle || r._renderTarget !== this.target) return list.call(r, items, cam, s, lights, pass);
      const L = r._renderLists.get(s, cam, r.lighting), draw = (l: Any[], p: Any = null) => { if (l.length) list.call(r, l, cam, s, lights, p); };
      if (this.stage === 0) {
        if (r._currentRenderObjectFunction !== r.renderObject || !this.fits()) {
          this.stats.skipped++; this.stage = 2;
          return list.call(r, plan.inside ? items : items.filter((i) => plan.where(i.object, false) !== FAR), cam, s, lights, pass);
        }
        this.draw(plan, L, draw);
        if (items === L.opaque && pass === null) return undefined;
      }
      if (this.stage === 1) {
        if (pass !== null && items === L.transparentDoublePass) { draw(this.restTwice, pass); return undefined; }
        if (items === L.transparent) { this.stage = 2; draw(this.rest); return undefined; }
      }
      return list.call(r, items, cam, s, lights, pass);
    };
    r._renderObjects = hook;
    this.unhook = () => { on = false; if (r._renderObjects === hook) r._renderObjects = list; };
  }

  private fits() {
    const rc = this.r._currentRenderContext;
    if (!this.ready || !rc?.depthTexture || rc.stencil || rc.sampleCount > 1 || rc.viewport || rc.scissor || rc.occlusionQueryCount > 0) return false;
    const d = this.r.backend.get(rc), z = this.r.backend.get(rc.depthTexture).texture;
    return !!d.currentPass && !!d.encoder && !!d.descriptor && !!z && (z.usage & (SRC | DST | ATTACH)) === (SRC | DST | ATTACH);
  }

  private between(f: (enc: GPUCommandEncoder) => void, flush = false) {
    const be = this.r.backend, d = be.get(this.r._currentRenderContext), desc = d.descriptor;
    d.currentPass.end();
    try {
      f(d.encoder);
      if (flush) { this.dev.queue.submit([d.encoder.finish()]); d.encoder = this.dev.createCommandEncoder({ label: 'door' }); }
    } finally {
      for (const a of desc.colorAttachments) if (a) a.loadOp = 'load';
      desc.depthStencilAttachment.depthLoadOp = 'load';
      be._continueTimestampQuery?.(desc);
      d.currentPass = d.encoder.beginRenderPass(desc);
      be._resetRenderContextData(d);
    }
  }

  private scissor(q: Rect) { this.r.backend.get(this.r._currentRenderContext).currentPass.setScissorRect(q[0], q[1], q[2], q[3]); }

  private clear(items: Any[], twice: Any[], draw: (l: Any[], p?: Any) => void) {
    if (!items.length) return;
    const back = twice.length ? twice.filter((i) => items.includes(i)) : twice;
    if (!back.length) { draw(items); return; }
    for (const i of back) i.material.side = THREE.BackSide;
    draw(back, 'backSide');
    for (const i of back) i.material.side = THREE.FrontSide;
    draw(items);
    for (const i of back) i.material.side = THREE.DoubleSide;
  }

  private send(S: Any, first: number, count: number, row: number[] | null) {
    const U = this.U;
    U[24] = first; U[25] = first + count;
    for (let i = 0; i < 4; i++) U[28 + i] = row ? row[i] : 0;
    this.dev.queue.writeBuffer(S.buf, 0, U, 0, U[22] > 0 ? FLOATS : HEAD * 4 + U[3] * ROW);
  }

  private bend(pl: number[]) {
    const cam = this.camera, V = cam.matrixWorldInverse.elements, W = cam.matrixWorld.elements;
    const nx = pl[0], nz = pl[2];
    const c = [V[0] * nx + V[8] * nz, V[1] * nx + V[9] * nz, V[2] * nx + V[10] * nz, nx * W[12] + nz * W[14] + pl[3]];
    return oblique(cam.projectionMatrix.elements, c);
  }

  private project(row: number[] | null) {
    const cam = this.camera, P = cam.projectionMatrix, e = P.elements;
    if (row) { this.was.copy(P); e[2] = row[0]; e[6] = row[1]; e[10] = row[2]; e[14] = row[3]; } else P.copy(this.was);
    cam.projectionMatrixInverse.copy(P).invert();
    (renderGroup as Any).needsUpdate = true;
  }

  private draw(plan: Plan, L: Any, draw: (l: Any[], p?: Any) => void) {
    const { near, far, both, farClear, rest, restTwice } = this, live = plan.count > 0;
    near.length = far.length = both.length = farClear.length = rest.length = restTwice.length = 0;
    this.stage = 1;
    for (const it of L.opaque as Any[]) {
      const k = plan.where(it.object, false);
      if (k === NEAR) near.push(it);
      else if (k === FAR) { if (live) far.push(it); }
      else if (k === BOTH) (live ? both : near).push(it);
      else if (k === TWICE) { near.push(it); if (live) far.push(it); }
    }
    for (const it of L.transparent as Any[]) {
      const k = plan.where(it.object, true);
      if (k === FAR) { if (live) farClear.push(it); } else if (k !== NONE) rest.push(it);
    }
    for (const it of L.transparentDoublePass as Any[]) { const k = plan.where(it.object, true); if (k !== FAR && k !== NONE) restTwice.push(it); }
    const S = this.stats;
    S.near = near.length; S.both = both.length; S.far = 0;

    if (!live) {
      if (plan.inside) { const K = this.fit(); this.between((e) => e.beginRenderPass(K.wipe).end()); }
      draw(near);
      return;
    }
    const K = this.fit(plan.inside), rect = pixels(plan.cover, K.w, K.h), size = [K.w, K.h], P = this.P;
    this.U[20] = 1 / K.w; this.U[21] = 1 / K.h;
    const A = this.set(K, 0), B = plan.batches;
    this.send(A, 0, plan.count, null);
    S.split++;
    if (plan.inside) this.between((e) => {
      const o = [rect[0], rect[1]], ext = [rect[2], rect[3]];
      K.tex.forEach((t: GPUTexture, i: number) => e.copyTextureToTexture({ texture: t, origin: o }, { texture: K.saved[i], origin: o }, ext));
      e.copyTextureToTexture({ texture: K.z }, { texture: K.savedZ }, size);
      e.beginRenderPass(K.wipe).end();
    });
    draw(near);

    const many = B.length > 1;
    B.forEach((b, i) => {
      const row = b.plane ? this.bend(b.plane) : null;
      const G = many || row ? this.set(K, i + 1) : A, q = many ? pixels(b.cover, K.w, K.h) : rect;
      if (G !== A) this.send(G, b.first, b.count, row);
      const solid = many ? far.slice() : far, glass = many ? farClear.slice() : farClear;
      plan.trim?.(solid, false, b.cover); plan.trim?.(glass, true, b.cover);
      S.far += solid.length + glass.length;
      const bent = row ? this.spare(K, 'bent') : null, prior = many && i > 0 ? this.spare(K, 'prior') : null;
      this.between((e) => {
        if (i === 0) e.copyTextureToTexture({ texture: K.z }, { texture: K.kept }, size);
        if (prior) e.copyTextureToTexture({ texture: K.z }, { texture: prior.t }, size);
        run(e, K.zOnly, P.hold, G.hold);
        if (plan.inside) run(e, K.all, this.thru!, K.gThru, q);
        else if (plan.fill) run(e, K.all, P.open, G.open, q);
        else run(e, K.zOnly, P.clear, G.clear, q);
      }, !!row);
      if (row) { this.project(row); S.clipped++; }
      try {
        if (solid.length || glass.length) { this.scissor(q); draw(solid); this.clear(glass, L.transparentDoublePass, draw); }
      } finally {
        if (row || prior) this.between((e) => {
          if (bent) { e.copyTextureToTexture({ texture: K.z }, { texture: bent.t }, size); run(e, K.zOnly, P.straighten, (G.straighten ??= group(this.dev, P.straighten, [...G.src, bent.v])), q); }
          if (prior) run(e, K.zOnly, P.merge, (G.merge ??= group(this.dev, P.merge, [...G.src, prior.v])));
        }, !!row);
        if (row) this.project(null);
      }
    });
    const M = plan.mask ? this.coverOf(K) : null;
    this.between((e) => {
      if (plan.gained) run(e, K.one, P.gain, A.gain, rect);
      plan.over?.({ encoder: e, color: K.cv, formats: this.colors, kept: K.kv, uniforms: A.buf, atlas: this.atlasView, rect, width: K.w, height: K.h });
      run(e, K.zOnly, P.back, A.back);
      if (M) {
        if (both.length) e.copyTextureToTexture({ texture: K.z }, { texture: M.mid }, size);
        else run(e, M.desc, P.cover, M.same);
        this.covered = M.out;
      }
    });
    draw(both);
    if (M && both.length) this.between((e) => run(e, M.desc, P.cover, M.g));
  }
}

export class Fader {
  private dev: GPUDevice;
  private format: GPUTextureFormat;
  private P: Pipe | null = null;
  private T: { tex: GPUTexture; view: GPUTextureView; g: GPUBindGroup } | null = null;
  readonly job: Promise<void>;

  constructor(dev: GPUDevice, format: GPUTextureFormat) {
    this.dev = dev; this.format = format;
    this.job = make(dev, 'door.fade', FADE, [{ format, blend: { color: { srcFactor: 'constant', dstFactor: 'one-minus-constant', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }])
      .then((p) => { this.P = p; }, (e) => { console.warn('[door] fading is off', e); });
  }

  target(w: number, h: number): GPUTextureView | null {
    if (!this.P) return null;
    if (!this.T || this.T.tex.width !== w || this.T.tex.height !== h) {
      this.free();
      const tex = this.dev.createTexture({ label: 'door.fade', size: [w, h], format: this.format, usage: ATTACH | BIND }), view = tex.createView();
      this.T = { tex, view, g: group(this.dev, this.P, [view], false) };
    }
    return this.T.view;
  }

  mix(onto: GPUTextureView, share: number) {
    if (!this.P || !this.T) return;
    const enc = this.dev.createCommandEncoder({ label: 'door.fade' });
    const e = enc.beginRenderPass({ colorAttachments: [{ view: onto, loadOp: 'load', storeOp: 'store' }] });
    e.setPipeline(this.P.pipe); e.setBindGroup(0, this.T.g); e.setBlendConstant([share, share, share, share]); e.draw(3); e.end();
    this.dev.queue.submit([enc.finish()]);
  }

  free() { this.T?.tex.destroy(); this.T = null; }
}
