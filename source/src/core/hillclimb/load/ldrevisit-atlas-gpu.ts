
import { fidelity, type Use } from '../../slim/compress-gpu.ts';
import { KERNEL_WGSL, UNJUDGED } from '../../slim/kernel-wgsl.ts';


type Any = any;

export interface Spot { tex: Any; level: number; layer: number; x: number; y: number }

export interface Batch {
  code(from: Spot, to: Spot, w: number, h: number, use: Use, judged: boolean): number;
  unpack(from: Spot, to: Spot, w: number, h: number): void;
  shrink(tex: Any, level: number, layer: number, x: number, y: number, w: number, h: number): void;
  copy(from: Spot, to: Spot, w: number, h: number): void;
  readonly room: number;
  drop(): void;
  end(): Promise<number[]>;
}

export interface Coder {
  begin(): Batch;
  make(w: number, h: number, layers: number, levels: number, format: string, label: string): Any;
}

const ROOM = 1 << 16, JOBS = 512, STRIDE = 256, SLOTS = 64;
const COPY_SRC = 1, COPY_DST = 2, SAMPLED = 4, TARGET = 16;
const MAP_READ = 1, BUF_SRC = 4, BUF_DST = 8, UNIFORM = 0x40, STORAGE = 0x80;

const LAYER = '  layer: u32,\n', ORIGIN = 'let o = vec2u(id.x, id.y + job.first) * 4u;';
export function placed(code: string) {
  if (!code.includes(LAYER) || !code.includes(ORIGIN)) return null;
  return code.replace(LAYER, `${LAYER}  origin: vec2u,\n`).replace(ORIGIN, 'let o = vec2u(id.x, id.y + job.first) * 4u + job.origin;');
}

const DRAW =   `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(1) @binding(0) var<uniform> shift: vec4i;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }
@fragment fn unpack(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(src, vec2i(p.xy) + shift.xy, 0); }
@fragment fn shrink(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy) * 2;
  let last = vec2i(textureDimensions(src)) - 1;
  return 0.25 * (textureLoad(src, q, 0) + textureLoad(src, min(q + vec2i(1, 0), last), 0) + textureLoad(src, min(q + vec2i(0, 1), last), 0) + textureLoad(src, min(q + 1, last), 0));
}`;

interface Step { group: Any; job: number; across: number; rows: number; at: number; pitch: number; to: Spot }

export class GpuCoder implements Coder {
  private dev: Any; private pipe: Any; private layouts: Any[]; private draws = new Map<string, { unpack: Any; shrink: Any }>();
  private jobs: Any; private out: Any; private errs: Any; private jobGroup: Any;
  private words = new Uint32Array((JOBS * STRIDE) / 4);
  private spare: Any[] = [];
  private views = new WeakMap<object, Map<number, Any>>();

  private constructor(dev: Any, pipe: Any, layouts: Any[]) {
    this.dev = dev; this.pipe = pipe; this.layouts = layouts;
    this.jobs = dev.createBuffer({ size: JOBS * STRIDE, usage: UNIFORM | BUF_DST });
    this.out = dev.createBuffer({ size: ROOM * 16, usage: STORAGE | BUF_SRC });
    this.errs = dev.createBuffer({ size: SLOTS * 16, usage: STORAGE | BUF_SRC | BUF_DST });
    this.jobGroup = dev.createBindGroup({ layout: layouts[1], entries: [{ binding: 0, resource: { buffer: this.jobs, size: 64 } }] });
  }

  static async open(dev: Any): Promise<GpuCoder> {
    const code = placed(KERNEL_WGSL);
    if (!code) throw new Error('encoder changed');
    const COMPUTE = 4, FRAGMENT = 2;
    const layouts = [
      dev.createBindGroupLayout({ entries: [
        { binding: 0, visibility: COMPUTE, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 1, visibility: COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: COMPUTE, buffer: { type: 'storage' } },
      ] }),
      dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: COMPUTE | FRAGMENT, buffer: { type: 'uniform', hasDynamicOffset: true } }] }),
      dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: FRAGMENT, texture: { sampleType: 'float' } }] }),
    ];
    const module = dev.createShaderModule({ label: 'atlas.compress', code });
    const draw = dev.createShaderModule({ label: 'atlas.draw', code: DRAW });
    const layout = dev.createPipelineLayout({ bindGroupLayouts: [layouts[2], layouts[1]] });
    const pass = (entryPoint: string, format: string) => dev.createRenderPipelineAsync({ label: 'atlas.draw', layout, vertex: { module: draw, entryPoint: 'vs' }, fragment: { module: draw, entryPoint, targets: [{ format }] } });
    const formats = ['rgba8unorm-srgb', 'rgba8unorm'];
    const [pipe, ...made] = await Promise.all([
      dev.createComputePipelineAsync({ label: 'atlas.compress', layout: dev.createPipelineLayout({ bindGroupLayouts: [layouts[0], layouts[1]] }), compute: { module, entryPoint: 'main' } }),
      ...formats.flatMap((f) => [pass('unpack', f), pass('shrink', f)]),
    ]);
    const c = new GpuCoder(dev, pipe, layouts);
    formats.forEach((f, i) => c.draws.set(f, { unpack: made[i * 2], shrink: made[i * 2 + 1] }));
    return c;
  }

  make(w: number, h: number, layers: number, levels: number, format: string, label: string) {
    return this.dev.createTexture({ label, size: [w, h, layers], mipLevelCount: levels, format, usage: COPY_SRC | COPY_DST | SAMPLED | (format.startsWith('bc') ? 0 : TARGET) });
  }

  private cached(tex: Any, key: number, make: () => Any) {
    let m = this.views.get(tex);
    if (!m) this.views.set(tex, (m = new Map()));
    let v = m.get(key);
    if (!v) m.set(key, (v = make()));
    return v;
  }
  private view(tex: Any, level: number, layer: number) {
    return this.cached(tex, level * 4096 + layer, () => tex.createView({ dimension: '2d', baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 }));
  }

  begin(): Batch {
    const dev = this.dev, W = this.words, signed = new Int32Array(W.buffer);
    dev.pushErrorScope('validation'); dev.pushErrorScope('out-of-memory');
    const enc = dev.createCommandEncoder({ label: 'atlas.compress' });
    enc.clearBuffer(this.errs);
    const judged: { texels: number; mask: number }[] = [];
    let steps: Step[] = [], n = 0, at = 0;
    const job = () => { if (n >= JOBS) throw new Error('atlas batch full'); return n++; };
    const flush = () => {
      if (!steps.length) return;
      const pass = enc.beginComputePass({ label: 'atlas.compress' });
      pass.setPipeline(this.pipe);
      for (const s of steps) { pass.setBindGroup(0, s.group); pass.setBindGroup(1, this.jobGroup, [s.job * STRIDE]); pass.dispatchWorkgroups(Math.ceil(s.across / 8), Math.ceil(s.rows / 8)); }
      pass.end();
      for (const s of steps) enc.copyBufferToTexture({ buffer: this.out, offset: s.at * 16, bytesPerRow: s.pitch * 16, rowsPerImage: s.rows },
        { texture: s.to.tex, mipLevel: s.to.level, origin: [s.to.x, s.to.y, s.to.layer] }, [s.across * 4, s.rows * 4, 1]);
      steps = []; at = 0;
    };
    const draw = (kind: 'unpack' | 'shrink', from: Spot, to: Spot, w: number, h: number) => {
      flush();
      const j = job();
      signed[(j * STRIDE) / 4] = from.x - to.x; signed[(j * STRIDE) / 4 + 1] = from.y - to.y;
      const group = this.cached(from.tex, 1e6 + from.level * 4096 + from.layer, () => dev.createBindGroup({ layout: this.layouts[2], entries: [{ binding: 0, resource: this.view(from.tex, from.level, from.layer) }] }));
      const whole = !to.x && !to.y && w === Math.max(1, to.tex.width >> to.level) && h === Math.max(1, to.tex.height >> to.level);
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: this.view(to.tex, to.level, to.layer), loadOp: whole ? 'clear' : 'load', storeOp: 'store' }] });
      pass.setPipeline(this.draws.get(to.tex.format)![kind]);
      pass.setBindGroup(0, group); pass.setBindGroup(1, this.jobGroup, [j * STRIDE]);
      if (!whole) pass.setScissorRect(to.x, to.y, w, h);
      pass.draw(3); pass.end();
    };
    return {
      get room() { return JOBS - n; },
      code: (from, to, w, h, use, judge) => {
        const across = Math.ceil(w / 4), down = Math.ceil(h / 4), pitch = Math.ceil(across / 16) * 16;
        let slot = UNJUDGED;
        if (judge) { slot = judged.length; if (slot >= SLOTS) throw new Error('atlas batch full'); judged.push({ texels: across * down * 16, mask: use.mask }); }
        const flags = (from.tex.format === 'rgba8unorm-srgb' ? 1 : 0) | (to.layer >= use.apart ? 2 : 0) | (use.covered ? 4 : 0);
        const group = this.cached(from.tex, 2e6 + from.level, () => dev.createBindGroup({ layout: this.layouts[0], entries: [
          { binding: 0, resource: from.tex.createView({ dimension: '2d-array', baseMipLevel: from.level, mipLevelCount: 1 }) },
          { binding: 1, resource: { buffer: this.out } }, { binding: 2, resource: { buffer: this.errs } },
        ] }));
        for (let row = 0; row < down;) {
          if (at + pitch > ROOM) flush();
          const rows = Math.min(down - row, Math.floor((ROOM - at) / pitch)), j = job();
          W.set([from.x + w, from.y + h, across, rows, row, pitch, at, slot, flags, from.layer, from.x, from.y], (j * STRIDE) / 4);
          steps.push({ group, job: j, across, rows, at, pitch, to: { ...to, y: to.y + row * 4 } });
          at += rows * pitch; row += rows;
        }
        return across * down;
      },
      unpack: (from, to, w, h) => draw('unpack', from, to, w, h),
      shrink: (tex, level, layer, x, y, w, h) => draw('shrink', { tex, level: level - 1, layer, x: 0, y: 0 }, { tex, level, layer, x, y }, w, h),
      copy: (from, to, w, h) => {
        flush();
        enc.copyTextureToTexture({ texture: from.tex, mipLevel: from.level, origin: [from.x, from.y, from.layer] }, { texture: to.tex, mipLevel: to.level, origin: [to.x, to.y, to.layer] }, [w, h, 1]);
      },
      drop: () => { dev.popErrorScope().catch(() => {}); dev.popErrorScope().catch(() => {}); },
      end: () => {
        flush();
        const size = judged.length * 16;
        const back = size ? this.spare.pop() ?? dev.createBuffer({ size: SLOTS * 16, usage: MAP_READ | BUF_DST }) : null;
        if (back) enc.copyBufferToBuffer(this.errs, 0, back, 0, size);
        if (n) dev.queue.writeBuffer(this.jobs, 0, W, 0, (n * STRIDE) / 4);
        dev.queue.submit([enc.finish()]);
        const scopes = Promise.all([dev.popErrorScope(), dev.popErrorScope()]);
        const read = back ? back.mapAsync(MAP_READ, 0, size).then(() => {
          const e = Float64Array.from(new Uint32Array(back.getMappedRange(0, size)), (v) => v * 16);
          back.unmap(); this.spare.push(back);
          return judged.map((q, i) => fidelity(e.subarray(i * 4, i * 4 + 4), q.texels, q.mask));
        }) : Promise.resolve([]);
        return Promise.all([scopes, read]).then(([bad, db]) => {
          const err = bad.find(Boolean);
          if (err) throw new Error(err.message);
          return db;
        });
      },
    };
  }
}
