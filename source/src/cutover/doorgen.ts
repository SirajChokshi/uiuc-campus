
import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { rooms } from './doorgen-rooms.ts';
import { COPY, OVER } from './doorgen-wgsl.ts';

const COPY_SRC = 0x01, COPY_DST = 0x02, BIND = 0x04, ATTACH = 0x10;
const LINGER = 5;

export type Move = ArrayLike<number> | { elements: ArrayLike<number> };

export interface Over {
  share?: number;
  move?: Move | null;
  depth?: number;
  alone?: boolean;
  middle?: number;
  hold?: boolean;
}

export interface KeptFrame {
  grab(draw?: () => void): boolean;
  over(o?: Over): boolean;
  slide(x: number, z: number): void;
  warm(): Promise<void>;
  free(): void;
  readonly held: boolean;
  readonly texture: GPUTexture | null;
  readonly width: number;
  readonly height: number;
}

interface Pass { pipe: GPURenderPipeline; layout: GPUBindGroupLayout }
interface Pic { tex: GPUTexture; view: GPUTextureView; over?: GPUBindGroup; copy?: GPUBindGroup; copyFor?: Pass }

const plane = new THREE.Matrix4();
export function carry(out: THREE.Matrix4, cam: THREE.Camera, kept: THREE.Matrix4, depth: number) {
  const e = cam.projectionMatrix.elements;
  const z = (e[14] - e[10] * depth) / (e[15] - e[11] * depth);
  plane.set(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, z, 0, 0, 0, 1);
  return out.multiplyMatrices(kept, cam.matrixWorld).multiply(cam.projectionMatrixInverse).multiply(plane);
}

const stats: { grabs: number; overs: number; intos: number; missed: number; heldMB: number; [k: string]: Any } = { grabs: 0, overs: 0, intos: 0, missed: 0, heldMB: 0 };
const bytesOf = (t: GPUTexture) => t.width * t.height * (t.format === 'rgba16float' ? 8 : 4);

class Screen {
  readonly dev: GPUDevice;
  readonly r: Any;
  readonly cam: THREE.Camera;
  readonly format: GPUTextureFormat;
  private context: Any;
  private smp: GPUSampler;
  private buf: GPUBuffer;
  private U = new Float32Array(20);
  private passes = new Map<string, Pass>();
  private jobs = new Map<string, Promise<Pass>>();
  private modules = new Map<string, GPUShaderModule>();
  private warmed: Promise<void> | null = null;
  private screen: GPUTexture | null = null;
  private screenView: GPUTextureView | null = null;
  private views = new WeakMap<GPUTexture, GPUTextureView>();
  private scratch: Pic | null = null;
  private timer = 0;
  private bytes = 0;
  private att: GPURenderPassColorAttachment = { view: null!, loadOp: 'load', storeOp: 'store', clearValue: [0, 0, 0, 1] };
  private desc: GPURenderPassDescriptor = { label: 'doorgen', colorAttachments: [this.att] };

  constructor(ctx: Ctx, dev: GPUDevice, context: Any, format: GPUTextureFormat) {
    this.r = ctx.renderer; this.cam = ctx.camera; this.dev = dev; this.context = context; this.format = format;
    this.smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.buf = dev.createBuffer({ label: 'doorgen', size: 80, usage: 0x48 });
  }

  canvas(): GPUTexture { return this.context.getCurrentTexture(); }
  private canvasView(t: GPUTexture) {
    if (t !== this.screen) { this.screen = t; this.screenView = t.createView(); }
    return this.screenView!;
  }

  private describe(kind: 'over' | 'copy', format: GPUTextureFormat): GPURenderPipelineDescriptor {
    let module = this.modules.get(kind);
    if (!module) this.modules.set(kind, (module = this.dev.createShaderModule({ label: `doorgen.${kind}`, code: kind === 'over' ? OVER : COPY })));
    const blend: GPUBlendState | undefined = kind === 'over' ? { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one' } } : undefined;
    return { label: `doorgen.${kind}`, layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format, ...(blend && { blend }) }] } };
  }
  private pass(kind: 'over' | 'copy', format: GPUTextureFormat): Pass {
    const k = kind + format;
    let p = this.passes.get(k);
    if (!p) { const pipe = this.dev.createRenderPipeline(this.describe(kind, format)); this.passes.set(k, (p = { pipe, layout: pipe.getBindGroupLayout(0) })); }
    return p;
  }
  private passSoon(kind: 'over' | 'copy', format: GPUTextureFormat): Promise<Pass> {
    const k = kind + format, had = this.passes.get(k);
    if (had) return Promise.resolve(had);
    let j = this.jobs.get(k);
    if (!j) {
      j = this.dev.createRenderPipelineAsync(this.describe(kind, format)).then((pipe) => {
        let p = this.passes.get(k);
        if (!p) this.passes.set(k, (p = { pipe, layout: pipe.getBindGroupLayout(0) }));
        return p;
      });
      j.catch(() => this.jobs.delete(k));
      this.jobs.set(k, j);
    }
    return j;
  }

  pic(w: number, h: number, format = this.format): Pic {
    const tex = this.dev.createTexture({ label: 'doorgen.kept', size: [w, h], format, usage: COPY_SRC | COPY_DST | BIND | ATTACH });
    this.count(bytesOf(tex));
    return { tex, view: tex.createView() };
  }
  drop(p: Pic | null) { if (p) { this.count(-bytesOf(p.tex)); p.tex.destroy(); } }
  private count(n: number) { this.bytes += n; stats.heldMB = +(this.bytes / 1048576).toFixed(1); }

  private draw(enc: GPUCommandEncoder, p: Pass, g: GPUBindGroup, view: GPUTextureView, load: boolean) {
    this.att.view = view; this.att.loadOp = load ? 'load' : 'clear';
    const e = enc.beginRenderPass(this.desc);
    e.setPipeline(p.pipe); e.setBindGroup(0, g); e.draw(3); e.end();
    this.att.view = null!;
  }
  private overGroup(p: Pass, pic: Pic) {
    return (pic.over ??= this.dev.createBindGroup({ layout: p.layout, entries: [{ binding: 0, resource: { buffer: this.buf } }, { binding: 1, resource: pic.view }, { binding: 2, resource: this.smp }] }));
  }
  private copyGroup(p: Pass, pic: Pic) {
    if (pic.copyFor !== p) { pic.copyFor = p; pic.copy = this.dev.createBindGroup({ layout: p.layout, entries: [{ binding: 0, resource: pic.view }, { binding: 1, resource: this.smp }] }); }
    return pic.copy!;
  }

  warm() {
    return (this.warmed ??= (async () => {
      const [over, copy] = await Promise.all([this.passSoon('over', this.format), this.format === 'rgba8unorm' ? null : this.passSoon('copy', 'rgba8unorm')]);
      const a = this.pic(1, 1), b = this.pic(1, 1), c = copy ? this.pic(1, 1, 'rgba8unorm') : null;
      this.set(null, 1, 0.5, 1);
      const enc = this.dev.createCommandEncoder();
      enc.copyTextureToTexture({ texture: b.tex }, { texture: a.tex }, [1, 1]);
      this.draw(enc, over, this.overGroup(over, a), b.view, true);
      if (copy && c) this.draw(enc, copy, this.copyGroup(copy, a), c.view, false);
      this.dev.queue.submit([enc.finish()]);
      await this.dev.queue.onSubmittedWorkDone();
      this.drop(a); this.drop(b); this.drop(c);
    })());
  }

  private set(m: ArrayLike<number> | null, share: number, middle: number, hold: number) {
    const U = this.U;
    if (m) for (let i = 0; i < 16; i++) U[i] = m[i];
    else { U.fill(0, 0, 16); U[0] = U[5] = U[10] = U[15] = 1; }
    U[16] = share; U[17] = middle; U[18] = hold; U[19] = 0;
    this.dev.queue.writeBuffer(this.buf, 0, U);
  }

  take(p: Pic | null, from = this.canvas()): Pic | null {
    if (!(from.usage & COPY_SRC) || !from.width || !from.height) { stats.missed++; this.drop(p); return null; }
    if (!p || p.tex.width !== from.width || p.tex.height !== from.height || p.tex.format !== from.format) { this.drop(p); p = this.pic(from.width, from.height, from.format); }
    const enc = this.dev.createCommandEncoder();
    enc.copyTextureToTexture({ texture: from }, { texture: p.tex }, [from.width, from.height]);
    this.dev.queue.submit([enc.finish()]);
    return p;
  }

  over(pic: Pic, m: ArrayLike<number> | null, share: number, middle: number, hold: boolean, alone: boolean) {
    const t = this.canvas(), p = this.pass('over', t.format);
    this.set(m, share, middle, hold ? 1 : 0);
    const enc = this.dev.createCommandEncoder();
    this.draw(enc, p, this.overGroup(p, pic), this.canvasView(t), !alone);
    this.dev.queue.submit([enc.finish()]);
  }

  backing(t: THREE.RenderTarget): GPUTexture | null {
    if (!t?.isRenderTarget || t.textures.length !== 1 || t.samples > 1) return null;
    this.r._textures.updateRenderTarget(t);
    const g: GPUTexture | undefined = this.r.backend.get(t.texture)?.texture;
    return g && g.usage & ATTACH && !g.format.endsWith('-srgb') ? g : null;
  }

  fill(to: GPUTexture) {
    const from = this.canvas();
    if (!(from.usage & COPY_SRC)) { stats.missed++; return false; }
    if (from.format === to.format && from.width === to.width && from.height === to.height && to.usage & COPY_DST) {
      const enc = this.dev.createCommandEncoder();
      enc.copyTextureToTexture({ texture: from }, { texture: to }, [from.width, from.height]);
      this.dev.queue.submit([enc.finish()]);
      return true;
    }
    let src: Pic;
    if (from.usage & BIND) src = { tex: from, view: this.canvasView(from) };
    else {
      this.scratch = this.take(this.scratch, from);
      if (!this.scratch) return false;
      src = this.scratch;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => { this.drop(this.scratch); this.scratch = null; }, LINGER * 1000) as unknown as number;
    }
    let view = this.views.get(to);
    if (!view) this.views.set(to, (view = to.createView()));
    const p = this.pass('copy', to.format), enc = this.dev.createCommandEncoder();
    this.draw(enc, p, this.copyGroup(p, src), view, false);
    this.dev.queue.submit([enc.finish()]);
    return true;
  }

  plain(draw: () => void) {
    const was = this.r.getRenderTarget();
    if (!was) { draw(); return; }
    this.r.setRenderTarget(null);
    try { draw(); } finally { this.r.setRenderTarget(was); }
  }
}

class Kept implements KeptFrame {
  private pic: Pic | null = null;
  private S: Screen | null = null;
  private seen = new THREE.Matrix4();
  private moved = new THREE.Matrix4();
  private m = new THREE.Matrix4();

  get held() { return !!this.pic; }
  get texture() { return this.pic?.tex ?? null; }
  get width() { return this.pic?.tex.width ?? 0; }
  get height() { return this.pic?.tex.height ?? 0; }

  grab(draw?: () => void) {
    const S = screen;
    if (!S) { draw?.(); return false; }
    if (draw) S.plain(draw);
    this.S = S; this.pic = S.take(this.pic);
    if (!this.pic) return false;
    stats.grabs++;
    const cam = S.cam;
    cam.updateMatrixWorld();
    this.seen.multiplyMatrices(cam.projectionMatrix, this.m.copy(cam.matrixWorld).invert());
    this.moved.copy(this.seen);
    return true;
  }

  slide(x: number, z: number) { this.moved.multiplyMatrices(this.seen, this.m.makeTranslation(-x, 0, -z)); }

  over(o: Over = {}) {
    const S = screen;
    if (!S || !this.pic) return false;
    const alone = !!o.alone, share = o.share ?? 1;
    if (!alone && share <= 0) return true;
    let m: ArrayLike<number> | null = null;
    if (o.move) m = (o.move as { elements?: ArrayLike<number> }).elements ?? (o.move as ArrayLike<number>);
    else if (o.depth !== undefined) { S.cam.updateMatrixWorld(); m = carry(this.m, S.cam, this.moved, o.depth).elements; }
    S.over(this.pic, m, share, o.middle ?? 0.5, o.hold ?? alone, alone);
    stats.overs++;
    return true;
  }

  warm() { return doorgen.warm(); }
  free() { this.S?.drop(this.pic); this.pic = null; }
}

let screen: Screen | null = null;
let why: 'starting' | 'disabled' | 'unavailable' | null = 'starting';

export const doorgen = {
  ...rooms,
  get usable() { return !!screen; },
  get why() { return why; },
  stats,
  keep(): KeptFrame { return new Kept(); },
  into(t: THREE.RenderTarget, draw: () => void): boolean {
    const S = screen;
    if (!S || !S.backing(t)) return false;
    S.plain(draw);
    const g = S.backing(t);
    if (g && S.fill(g)) stats.intos++;
    return true;
  },
  warm(): Promise<void> {
    const S = screen;
    if (!S) return Promise.resolve();
    return S.warm().catch((e) => {
      if (screen !== S) return;
      (cut.notes.errors ??= []).push(`doorgen: ${e?.message ?? e}`);
      screen = null; why = 'unavailable';
    });
  },
  canvas(): GPUTexture | null { return screen ? screen.canvas() : null; },
  carry,
};

function copyable(context: Any): GPUTextureFormat | null {
  const c = context.getConfiguration?.();
  if (!c) return null;
  const usage = c.usage ?? ATTACH;
  if (!(usage & COPY_SRC)) context.configure({ ...c, usage: usage | COPY_SRC });
  return c.format;
}

export function startDoorgen(ctx: Ctx) {
  if (ctx.config.params.get('doorgen') === 'off') { why = 'disabled'; return; }
  const E: Any = cut.engine, be: Any = (ctx.renderer as Any)?.backend;
  const context = be?.context;
  why = 'unavailable';
  if (!E || !be?.isWebGPUBackend || !context?.getCurrentTexture) return;
  const format = copyable(context) ?? E.format ?? E.app?.format;
  if (!format) return;
  screen = new Screen(ctx, E.app?.device ?? be.device, context, format);
  why = null;
  cut.notes.doorgen = stats;
}

(globalThis as Any).__doorgen = doorgen;
