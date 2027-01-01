import type { Any } from './api.ts';
import type { OverPass } from './door-ext.ts';
import { MOST } from './door-geom.ts';
import { TFLOATS, TONE } from './doorview-tone-wgsl.ts';
import { XB, XFLOATS, classify, extend, level, shade, sheen } from './doorview-wgsl.ts';


interface Pipe { pipe: GPURenderPipeline; layout: GPUBindGroupLayout }
const FRAG = 2, COMP = 4, STORAGE = 0x80, COPY = 0x08;

function declared(code: string) {
  return [...code.matchAll(/@group\(0\)\s*@binding\((\d+)\)\s*var(<[^>]*>)?\s*(\w+)\s*:\s*([^;]+);/g)].map((m) => ({ binding: +m[1], space: m[2] ?? '', type: m[4].trim() }));
}
function entry(b: ReturnType<typeof declared>[number], visibility: number): GPUBindGroupLayoutEntry {
  if (b.space.includes('uniform')) return { binding: b.binding, visibility, buffer: { type: 'uniform' } };
  if (b.space.includes('storage')) return { binding: b.binding, visibility, buffer: { type: b.space.includes('read_write') ? 'storage' : 'read-only-storage' } };
  return { binding: b.binding, visibility, texture: { sampleType: b.type.includes('depth') ? 'depth' : 'unfilterable-float' } };
}

export interface Street { g0: GPUTextureView | null; g1: GPUTextureView | null; color: GPUTextureView | null; depth: GPUTextureView | null; glaze: GPUTextureView | null }

export class Passes {
  readonly X = new Float32Array(XFLOATS);
  readonly common: string | null;
  ready = false;
  broken = false;
  moved: () => void = () => {};
  private dev: GPUDevice;
  private base: string;
  private buf: GPUBuffer;
  private own: GPUBuffer;
  private tally: GPUBuffer;
  private none: GPUTextureView;
  private job: Promise<boolean> | null = null;
  private glass!: Pipe; private tone!: Pipe;
  private count!: GPUComputePipeline; private mark!: GPUComputePipeline;
  private cl!: GPUBindGroupLayout;
  private lvl!: GPUComputePipeline; private ll!: GPUBindGroupLayout; private lift: GPUBuffer;
  readonly T = new Float32Array(TFLOATS);
  private tbuf: GPUBuffer; private kbuf: GPUBuffer; private tpipe!: GPUComputePipeline; private tl!: GPUBindGroupLayout;
  private made = new Map<string, { key: unknown[]; g: GPUBindGroup }>();
  private desc: GPURenderPassDescriptor = { label: 'doorview.over', colorAttachments: [{ view: null as Any, loadOp: 'load', storeOp: 'store' }] };
  private street: Street | null = null;
  private idle = false;

  constructor(dev: GPUDevice, common: string, floats: number) {
    this.dev = dev; this.base = common; this.common = extend(common);
    this.buf = dev.createBuffer({ label: 'doorview', size: XFLOATS * 4 + 16, usage: STORAGE | COPY });
    this.own = dev.createBuffer({ label: 'doorview.frame', size: floats * 4, usage: 0x48 });
    this.tally = dev.createBuffer({ label: 'doorview.tally', size: 64, usage: STORAGE | COPY });
    this.lift = dev.createBuffer({ label: 'doorview.lift', size: 16, usage: STORAGE | COPY });
    this.tbuf = dev.createBuffer({ label: 'doorview.tone', size: TFLOATS * 4, usage: 0x48 });
    this.kbuf = dev.createBuffer({ label: 'doorview.scale', size: 16, usage: STORAGE | COPY | 4 });
    this.none = dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 4 }).createView();
  }

  binds() { return [{ binding: XB, resource: { buffer: this.buf } }]; }

  private format: GPUTextureFormat | null = null;
  prepare(format: GPUTextureFormat): Promise<boolean> {
    this.format ??= format;
    return (this.job ??= this.build(format).then(() => (this.ready = true), (e) => { this.broken = true; console.warn('[doorview] added passes are off', e); return false; }));
  }

  private layout(code: string, vis: number) {
    const layout = this.dev.createBindGroupLayout({ entries: declared(code).map((b) => entry(b, vis)) });
    return { layout, pl: this.dev.createPipelineLayout({ bindGroupLayouts: [layout] }) };
  }

  private async render(label: string, code: string, format: GPUTextureFormat, color: GPUBlendComponent): Promise<Pipe> {
    const { layout, pl } = this.layout(code, FRAG), module = this.dev.createShaderModule({ label, code });
    const pipe = await this.dev.createRenderPipelineAsync({ label, layout: pl, vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format, blend: { color, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] } });
    return { pipe, layout };
  }

  private async build(format: GPUTextureFormat) {
    const d = this.dev, cc = classify(this.base), cl = this.layout(cc, COMP), module = d.createShaderModule({ label: 'doorview.classify', code: cc });
    this.cl = cl.layout;
    const comp = (entryPoint: string) => d.createComputePipelineAsync({ label: `doorview.${entryPoint}`, layout: cl.pl, compute: { module, entryPoint } });
    const lc = level(this.common!), ll = this.layout(lc, COMP);
    this.ll = ll.layout;
    const tl = this.layout(TONE, COMP); this.tl = tl.layout;
    [this.glass, this.tone, this.count, this.mark, this.lvl, this.tpipe] = await Promise.all([
      this.render('doorview.glass', sheen(this.common!), format, { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }),
      this.render('doorview.shade', shade(this.common!), format, { srcFactor: 'zero', dstFactor: 'src', operation: 'add' }),
      comp('count'), comp('mark'),
      d.createComputePipelineAsync({ label: 'doorview.level', layout: ll.pl, compute: { module: d.createShaderModule({ label: 'doorview.level', code: lc }), entryPoint: 'main' } }),
      d.createComputePipelineAsync({ label: 'doorview.tone', layout: tl.pl, compute: { module: d.createShaderModule({ label: 'doorview.tone', code: TONE }), entryPoint: 'main' } }),
    ]);
    const t = d.createTexture({ size: [1, 1], format, usage: 0x10 }), enc = d.createCommandEncoder({ label: 'doorview.warm' });
    const e = enc.beginRenderPass({ colorAttachments: [{ view: t.createView(), loadOp: 'clear', storeOp: 'discard' }] });
    e.setPipeline(this.glass.pipe); e.setPipeline(this.tone.pipe); e.end();
    const c = enc.beginComputePass(); c.setPipeline(this.count); c.setPipeline(this.mark); c.setPipeline(this.lvl); c.setPipeline(this.tpipe); c.end();
    d.queue.submit([enc.finish()]);
    try { await d.queue.onSubmittedWorkDone(); } finally { t.destroy(); }
  }

  fit(w: number, h: number) {
    const need = XFLOATS * 4 + Math.ceil((w * h) / 2) * 4 + 16;
    if (this.buf.size >= need) return;
    const old = this.buf;
    this.buf = this.dev.createBuffer({ label: 'doorview', size: need, usage: STORAGE | COPY });
    this.moved(); this.made.clear();
    old.destroy();
  }

  off() {
    this.street = null;
    if (this.idle) return;
    this.X.fill(0); this.dev.queue.writeBuffer(this.buf, 0, this.X); this.idle = true;
  }

  private group(name: string, layout: GPUBindGroupLayout, list: [number, Any][]) {
    const had = this.made.get(name);
    if (had && had.key.every((k, i) => k === list[i][1])) return had.g;
    const g = this.dev.createBindGroup({ layout, entries: list.map(([binding, r]) => ({ binding, resource: typeof r.mapAsync === 'function' ? { buffer: r } : r })) });
    this.made.set(name, { key: list.map((l) => l[1]), g });
    return g;
  }

  private kinds(s: Street): [number, Any][] { return [[XB, this.buf], [9, s.g0 ?? this.none], [10, s.g1 ?? this.none], [11, s.glaze ?? this.none]]; }

  send(s: Street, U: Float32Array | null, rows: number, counting: boolean) {
    this.street = s; this.idle = false;
    const q = this.dev.queue;
    q.writeBuffer(this.buf, 0, this.X);
    if (!U || !s.depth) return;
    q.writeBuffer(this.own, 0, U as Float32Array<ArrayBuffer>);
    const enc = this.dev.createCommandEncoder({ label: 'doorview.classify' }), p = enc.beginComputePass();
    p.setBindGroup(0, this.group('classify', this.cl, [[0, this.own], ...this.kinds(s), [12, s.depth], [13, this.tally]]));
    if (counting) { p.setPipeline(this.count); p.dispatchWorkgroups(Math.min(rows, MOST)); }
    const n = Math.ceil((this.X[22] * this.X[23]) / 128), wide = Math.min(n, 32768);
    p.setPipeline(this.mark); p.dispatchWorkgroups(wide, Math.ceil(n / wide));
    p.end();
    q.submit([enc.finish()]);
  }

  expose(ev: GPUTextureView | null) {
    this.T[4] = ev ? 1 : 0;
    this.dev.queue.writeBuffer(this.tbuf, 0, this.T);
    const enc = this.dev.createCommandEncoder({ label: 'doorview.tone' }), c = enc.beginComputePass();
    c.setPipeline(this.tpipe); c.setBindGroup(0, this.group('expose', this.tl, [[0, this.tbuf], [1, ev ?? this.none], [2, this.kbuf]]));
    c.dispatchWorkgroups(1); c.end();
    this.dev.queue.submit([enc.finish()]);
  }

  async readTone() {
    const b = this.dev.createBuffer({ size: 16, usage: 9 }), enc = this.dev.createCommandEncoder();
    enc.copyBufferToBuffer(this.kbuf, 0, b, 0, 16); this.dev.queue.submit([enc.finish()]);
    await b.mapAsync(1);
    const [scale, want, seen, now] = new Float32Array(b.getMappedRange().slice(0)); b.destroy();
    return { scale, want, seen, now };
  }

  over(o: OverPass, depth: GPUTextureView | null, glass: boolean, lift = false) {
    const s = this.street;
    if (!s || o.formats[0] !== this.format) return;
    if (lift) {
      const c = o.encoder.beginComputePass();
      c.setPipeline(this.lvl); c.setBindGroup(0, this.group('level', this.ll, [[0, o.uniforms], [1, o.kept], [2, o.atlas], ...this.kinds(s), [12, s.color ?? this.none], [13, o.color[0]], [14, this.lift]]));
      c.dispatchWorkgroups(1); c.end();
    }
    (this.desc.colorAttachments as GPURenderPassColorAttachment[])[0].view = o.color[0];
    const e = o.encoder.beginRenderPass(this.desc), src: [number, Any][] = [[0, o.uniforms], [1, o.kept], [2, o.atlas]];
    e.setScissorRect(o.rect[0], o.rect[1], o.rect[2], o.rect[3]);
    if (depth) { e.setPipeline(this.tone.pipe); e.setBindGroup(0, this.group('tone', this.tone.layout, [...src, [XB, this.buf], [12, depth], [15, this.kbuf]])); e.draw(3); }
    if (glass) { e.setPipeline(this.glass.pipe); e.setBindGroup(0, this.group('glass', this.glass.layout, [...src, ...this.kinds(s), [12, s.color ?? this.none], [14, this.lift], [15, this.kbuf]])); e.draw(3); }
    e.end();
  }

  free() {
    this.made.clear(); this.street = null;
    const least = XFLOATS * 4 + 16;
    if (this.buf.size <= least) return;
    const old = this.buf;
    this.buf = this.dev.createBuffer({ label: 'doorview', size: least, usage: STORAGE | COPY });
    this.X.fill(0); this.idle = true;
    this.moved(); old.destroy();
  }
}
