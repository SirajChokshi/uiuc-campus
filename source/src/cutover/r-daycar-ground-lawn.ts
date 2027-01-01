import type { Stance } from '../modules/characters/api.ts';
import type { Any } from './api.ts';
import { into, uniform } from './compose-gpu.ts';
import { openedCode, pressCode, pressedCode, PRESS_HEAD, PRESS_PAD, PRESS_ROWS, PRESSED } from './r-daycar-ground-lawn-wgsl.ts';



const HDR: GPUTextureFormat = 'rgba16float';
const STRIDE = PRESS_ROWS * 4, REACH = 12;
const CALM = 0.6;

export function bladeSun(app: Any, eng: URLSearchParams): () => number {
  let calm = CALM;
  for (const kv of String(eng.get('plants') ?? '').split(',')) {
    const [k, v] = kv.split(':');
    if (k === 'calm' && v && Number.isFinite(+v)) calm = +v;
  }
  const back = calm > 0.1 && calm < 1 ? 1 / calm : 1;
  let turf: boolean | null = null, on: Any[] = [];
  return () => {
    if (turf === null) {
      turf = !!app.shade?.stats?.().ultra?.['r-leaf-plants']?.turf;
      if (turf) on = ['u-r-leaf-plants', 'c-r-leaf-plants-all', 'c-all'].map((n) => app.switch?.(n) ?? { on: true });
    }
    if (!turf) return 1;
    for (const s of on) if (!s.on) return 1;
    return back;
  };
}

interface Held { who: object; hero: boolean; x: number; y: number; z: number; half: number; size: number; p: Float32Array }

export class LawnPress {
  readonly buf: GPUBuffer;
  readonly none: GPUTextureView;
  n = 0;
  private dev: GPUDevice;
  private U = new Float32Array(PRESS_HEAD * 4 + PRESSED * STRIDE);
  private layout!: GPUBindGroupLayout; private openLayout!: GPUBindGroupLayout; private findLayout!: GPUBindGroupLayout; private find!: GPURenderPipeline;
  private mask: GPUTexture | null = null; private maskView!: GPUTextureView; private marked!: GPUBindGroup; private size = [0, 0];
  private findDesc: GPURenderPassDescriptor = { label: 'daycar.pressed', colorAttachments: [into(null!, false)] };
  private press!: GPURenderPipeline; private opened!: GPURenderPipeline;
  private openDesc: GPURenderPassDescriptor = { label: 'daycar.pressed.open', colorAttachments: [], depthStencilAttachment: { view: null!, depthLoadOp: 'load', depthStoreOp: 'store' } };
  private held: Held[] = []; private count = 0;
  private sets = new Map<GPUTextureView, { g: GPUTextureView; raw: GPUTextureView; group: GPUBindGroup }>();
  private marks = new Map<GPUTextureView, { z: GPUTextureView; group: GPUBindGroup }>();
  private desc: GPURenderPassDescriptor = { label: 'daycar.press', colorAttachments: [into(null!)], depthStencilAttachment: { view: null!, depthLoadOp: 'load', depthStoreOp: 'store' } };
  private hero: () => { x: number; y: number; z: number } | null;
  private heroAt = [0, 0, 0];
  private fresh = false; private idle = 0;
  private joined = new WeakSet<object>(); private next: GPUTextureView | null = null;
  private armed: { h: Any; T: Any; raw: GPUTextureView; eye: { x: number; y: number; z: number } } | null = null;

  constructor(dev: GPUDevice, hero: () => { x: number; y: number; z: number } | null) {
    this.dev = dev; this.hero = hero;
    this.buf = uniform(dev, this.U.byteLength);
    this.none = dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 0x04 }).createView();
  }

  async open(seedFormat: GPUTextureFormat) {
    const d = this.dev;
    const u: GPUBindGroupLayoutEntry = { binding: 0, visibility: 3, buffer: {} };
    const t = (binding: number, sampleType: GPUTextureSampleType): GPUBindGroupLayoutEntry => ({ binding, visibility: 2, texture: { sampleType } });
    this.layout = d.createBindGroupLayout({ entries: [u, t(1, 'unfilterable-float'), t(2, 'depth'), t(3, 'unfilterable-float')] });
    this.findLayout = d.createBindGroupLayout({ entries: [u, t(1, 'depth'), t(2, 'depth')] });
    this.openLayout = d.createBindGroupLayout({ entries: [u, t(1, 'unfilterable-float')] });
    const primitive: GPUPrimitiveState = { cullMode: 'front' };
    const make = (label: string, code: string, layout: GPUBindGroupLayout, targets: GPUColorTargetState[], depthStencil?: GPUDepthStencilState) => {
      const module = d.createShaderModule({ label, code });
      return d.createRenderPipelineAsync({ label, layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }), primitive,
        vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets }, ...(depthStencil && { depthStencil }) });
    };
    [this.press, this.find, this.opened] = await Promise.all([
      make('daycar.press', pressCode, this.layout, [{ format: HDR, writeMask: 0 }], { format: seedFormat, depthWriteEnabled: true, depthCompare: 'greater' }),
      make('daycar.pressed.find', pressedCode, this.findLayout, [{ format: 'r8unorm' }]),
      make('daycar.pressed.open', openedCode, this.openLayout, [], { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always' }),
    ]);
  }

  posed(all: readonly Stance[]) {
    let n = 0;
    for (const s of all) {
      if (n >= PRESSED) break;
      const h = (this.held[n++] ??= { who: s.who, hero: false, x: 0, y: 0, z: 0, half: 0, size: 1, p: new Float32Array(24) });
      h.who = s.who; h.hero = s.hero; h.x = s.x; h.y = s.y; h.z = s.z; h.half = s.half || 0.05; h.size = s.size;
      for (let i = 0; i < 24; i++) h.p[i] = s.points[i];
      const P = this.hero();
      if (s.hero && P) { this.heroAt[0] = P.x; this.heroAt[1] = P.y; this.heroAt[2] = P.z; }
    }
    this.count = n; this.fresh = true; this.idle = 0;
  }

  arm(h: Any, T: Any, raw: GPUTextureView, toEye: Float32Array, toClip: Float32Array, eye: { x: number; y: number; z: number }, proj: ArrayLike<number>) {
    const U = this.U;
    U.set(toEye, 0); U.set(toClip, 16);
    U[32] = T.w; U[33] = T.h; U[34] = 1 / T.w; U[35] = 1 / T.h;
    U[37] = proj[10]; U[38] = proj[14];
    this.n = 0; U[36] = 0;
    this.fresh = false;
    if (++this.idle > 2) this.count = 0;
    this.armed = { h, raw, eye, T };
  }

  private fill(eye: { x: number; y: number; z: number }) {
    const U = this.U, P = this.hero();
    let n = 0;
    U[40] = U[41] = 1e9; U[44] = U[45] = -1e9;
    for (let i = 0; i < this.count; i++) {
      const h = this.held[i], S = h.p;
      const late = h.hero && !this.fresh && !!P;
      const dx = (late ? P!.x - this.heroAt[0] : 0) - eye.x, dy = (late ? P!.y - this.heroAt[1] : 0) - eye.y, dz = (late ? P!.z - this.heroAt[2] : 0) - eye.z;
      if (Math.hypot(h.x + dx, h.z + dz) > REACH) continue;
      const g = Math.min(h.y, Math.max(h.y - 0.15, Math.min(S[1], S[4], S[13], S[16])));
      const o = PRESS_HEAD * 4 + n * STRIDE;
      U[o] = h.x + dx; U[o + 1] = g + dy; U[o + 2] = h.z + dz; U[o + 3] = h.half;
      U[o + 4] = S[0] + dx; U[o + 5] = S[2] + dz; U[o + 6] = S[6] + dx; U[o + 7] = S[8] + dz;
      U[o + 8] = S[12] + dx; U[o + 9] = S[14] + dz; U[o + 10] = S[18] + dx; U[o + 11] = S[20] + dz;
      U[o + 12] = Math.max(0, Math.min(S[1], S[4], S[7]) - g); U[o + 13] = Math.max(0, Math.min(S[13], S[16], S[19]) - g); U[o + 14] = h.size;
      if (!this.rect(o)) continue;
      U[40] = Math.min(U[40], U[o + 16]); U[41] = Math.min(U[41], U[o + 17]);
      U[44] = Math.max(U[44], U[o + 18]); U[45] = Math.max(U[45], U[o + 19]);
      n++;
    }
    this.n = U[36] = n;
    this.fresh = false;
  }

  private rect(o: number) {
    const U = this.U, w = U[32], h = U[33];
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (let k = 0; k < 4; k++) {
      const x = U[o + 4 + k * 2], z = U[o + 5 + k * 2];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    let a = 1e9, b = 1e9, c = -1e9, d = -1e9;
    for (let k = 0; k < 8; k++) {
      const x = k & 1 ? x1 + PRESS_PAD : x0 - PRESS_PAD, y = U[o + 1] + (k & 2 ? 0.16 : -0.1), z = k & 4 ? z1 + PRESS_PAD : z0 - PRESS_PAD;
      const cw = U[19] * x + U[23] * y + U[27] * z + U[31];
      if (cw < 0.05) { a = b = 0; c = w; d = h; break; }
      const px = ((U[16] * x + U[20] * y + U[24] * z + U[28]) / cw * 0.5 + 0.5) * w, py = (0.5 - (U[17] * x + U[21] * y + U[25] * z + U[29]) / cw * 0.5) * h;
      a = Math.min(a, px); b = Math.min(b, py); c = Math.max(c, px); d = Math.max(d, py);
    }
    a = Math.max(0, Math.floor(a - 1)); b = Math.max(0, Math.floor(b - 1)); c = Math.min(w, Math.ceil(c + 1)); d = Math.min(h, Math.ceil(d + 1));
    U[o + 16] = a; U[o + 17] = b; U[o + 18] = c; U[o + 19] = d;
    return c > a && d > b;
  }

  private scissor(e: GPURenderPassEncoder) {
    const U = this.U;
    e.setScissorRect(U[40], U[41], U[44] - U[40], U[45] - U[41]);
  }

  inside(e: GPURenderPassEncoder) {
    const A = this.armed;
    if (!A) return;
    this.armed = null;
    const { h, raw } = A, g = h.gbuf?.[0];
    if (g) this.fill(A.eye);
    this.dev.queue.writeBuffer(this.buf, 0, this.U, 0, PRESS_HEAD * 4 + this.n * STRIDE);
    if (!this.n) return;
    let set = this.sets.get(h.depth);
    if (!set || set.g !== g || set.raw !== raw) {
      if (this.sets.size > 4) this.sets.clear();
      set = { g, raw, group: this.dev.createBindGroup({ layout: this.layout, entries: [{ binding: 0, resource: { buffer: this.buf } }, { binding: 1, resource: raw }, { binding: 2, resource: h.depth }, { binding: 3, resource: g }] }) };
      this.sets.set(h.depth, set);
    }
    e.setPipeline(this.press); e.setBindGroup(0, set.group); e.draw(36, this.n);
  }

  alone(enc: GPUCommandEncoder) {
    const A = this.armed;
    if (!A) return;
    (this.desc.colorAttachments as GPURenderPassColorAttachment[])[0].view = A.T.color;
    this.desc.depthStencilAttachment!.view = A.T.z;
    if (!this.count) { this.armed = null; this.dev.queue.writeBuffer(this.buf, 0, this.U, 0, PRESS_HEAD * 4); return; }
    const e = enc.beginRenderPass(this.desc);
    this.inside(e);
    e.end();
  }

  drop() {
    this.armed = null;
    if (!this.n && !this.U[36]) return;
    this.n = this.U[36] = 0;
    this.dev.queue.writeBuffer(this.buf, 0, this.U, 0, PRESS_HEAD * 4);
  }


  ahead(s: Any, depth: GPUTextureView) {
    this.next = depth;
    if (this.joined.has(s)) return;
    this.joined.add(s);
    const was = s.beforeSolid;
    s.beforeSolid = (enc: GPUCommandEncoder) => { was?.(enc); this.uncover(enc); };
  }

  findIn(enc: GPUCommandEncoder, T: Any, depth: GPUTextureView) {
    if (!this.n) return this.none;
    if (!this.mask || this.size[0] !== T.w || this.size[1] !== T.h) {
      this.mask?.destroy();
      this.mask = this.dev.createTexture({ label: 'daycar.pressed', size: [T.w, T.h], format: 'r8unorm', usage: 0x14 });
      this.maskView = this.mask.createView(); this.size = [T.w, T.h];
      (this.findDesc.colorAttachments as GPURenderPassColorAttachment[])[0].view = this.maskView;
      this.marked = this.dev.createBindGroup({ layout: this.openLayout, entries: [{ binding: 0, resource: { buffer: this.buf } }, { binding: 1, resource: this.maskView }] });
    }
    let g = this.marks.get(depth);
    if (!g || g.z !== T.z) {
      if (this.marks.size > 4) this.marks.clear();
      g = { z: T.z, group: this.dev.createBindGroup({ layout: this.findLayout, entries: [{ binding: 0, resource: { buffer: this.buf } }, { binding: 1, resource: T.z }, { binding: 2, resource: depth }] }) };
      this.marks.set(depth, g);
    }
    const e = enc.beginRenderPass(this.findDesc);
    this.scissor(e);
    e.setPipeline(this.find); e.setBindGroup(0, g.group); e.draw(36, this.n);
    e.end();
    return this.maskView;
  }

  uncover(enc: GPUCommandEncoder) {
    if (!this.n) return;
    this.openDesc.depthStencilAttachment!.view = this.next!;
    const o = enc.beginRenderPass(this.openDesc);
    this.scissor(o);
    o.setPipeline(this.opened); o.setBindGroup(0, this.marked); o.draw(36, this.n);
    o.end();
  }
}
