
import { fidelity } from '../../slim/compress-gpu.ts';
import { KERNEL_WGSL, UNJUDGED } from '../../slim/kernel-wgsl.ts';


type Any = any;

export interface Spot { tex: Any; level: number; layer: number; x: number; y: number }
export const spot = (tex: Any, level = 0, layer = 0, x = 0, y = 0): Spot => ({ tex, level, layer, x, y });

export interface Batch {
  code(from: Spot, to: Spot, w: number, h: number, judge?: number): void;
  unpack(from: Spot, to: Spot, w: number, h: number): void;
  shrink(tex: Any): void;
  end(): Promise<number[]>;
}

export interface Coder {
  make(w: number, h: number, layers: number, levels: number, format: string, label: string): Any;
  write(to: Spot, px: Uint8Array | Uint8ClampedArray, w: number, h: number): void;
  begin(): Batch;
}

export const ROOM = 1 << 17;
const JOBS = 256, SLOTS = 64, STRIDE = 256;
const MAP_READ = 1, SRC = 4, DST = 8, UNIFORM = 0x40, STORAGE = 0x80;
const LABEL = 'tmaps';

const LAYER = '  layer: u32,\n', ORIGIN = 'let o = vec2u(id.x, id.y + job.first) * 4u;';
export function placed(code: string) {
  if (![LAYER, ORIGIN].every((s) => code.includes(s))) return null;
  return code.replace(LAYER, `${LAYER}  origin: vec2u,\n`).replace(ORIGIN, 'let o = vec2u(id.x, id.y + job.first) * 4u + job.origin;');
}

const UNPACK =   `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> shift: vec4i;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(src, vec2i(p.xy) + shift.xy, 0); }`;

interface Step { group: Any; job: number; across: number; rows: number; at: number; pitch: number; to: Spot }

export class GpuCoder implements Coder {
  private dev: Any; private pipe: Any; private layouts: Any[]; private draws: Map<string, Any>;
  private grow: (tex: Any, enc: Any) => void;
  private jobs: Any; private out: Any; private errs: Any; private jobGroup: Any;
  private words = new Uint32Array((JOBS * STRIDE) / 4);
  private spare: Any[] = [];

  private constructor(dev: Any, pipe: Any, layouts: Any[], draws: Map<string, Any>, grow: (tex: Any, enc: Any) => void) {
    this.dev = dev; this.pipe = pipe; this.layouts = layouts; this.draws = draws; this.grow = grow;
    this.jobs = dev.createBuffer({ size: JOBS * STRIDE, usage: UNIFORM | DST });
    this.out = dev.createBuffer({ size: ROOM * 16, usage: STORAGE | SRC });
    this.errs = dev.createBuffer({ size: SLOTS * 16, usage: STORAGE | SRC | DST });
    this.jobGroup = dev.createBindGroup({ layout: layouts[1], entries: [{ binding: 0, resource: { buffer: this.jobs, size: 48 } }] });
  }

  static async open(dev: Any, grow: (tex: Any, enc: Any) => void): Promise<GpuCoder> {
    const code = placed(KERNEL_WGSL);
    if (!code) throw new Error('encoder changed');
    const COMPUTE = 4, FRAGMENT = 2, uniform = { type: 'uniform', hasDynamicOffset: true };
    const layouts = [
      dev.createBindGroupLayout({ entries: [
        { binding: 0, visibility: COMPUTE, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 1, visibility: COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: COMPUTE, buffer: { type: 'storage' } },
      ] }),
      dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: COMPUTE, buffer: uniform }] }),
      dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: FRAGMENT, texture: { sampleType: 'float' } }, { binding: 1, visibility: FRAGMENT, buffer: uniform }] }),
    ];
    const module = dev.createShaderModule({ label: LABEL, code }), draw = dev.createShaderModule({ label: LABEL, code: UNPACK });
    const layout = dev.createPipelineLayout({ bindGroupLayouts: [layouts[2]] }), formats = ['rgba8unorm', 'rgba8unorm-srgb'];
    const [pipe, ...made] = await Promise.all([
      dev.createComputePipelineAsync({ label: LABEL, layout: dev.createPipelineLayout({ bindGroupLayouts: [layouts[0], layouts[1]] }), compute: { module, entryPoint: 'main' } }),
      ...formats.map((format) => dev.createRenderPipelineAsync({ label: LABEL, layout, vertex: { module: draw, entryPoint: 'vs' }, fragment: { module: draw, entryPoint: 'fs', targets: [{ format }] } })),
    ]);
    return new GpuCoder(dev, pipe, layouts, new Map(formats.map((f, i) => [f, made[i]])), grow);
  }

  make(w: number, h: number, layers: number, levels: number, format: string, label: string) {
    return this.dev.createTexture({ label, size: [w, h, layers], mipLevelCount: levels, format, usage: format.startsWith('bc') ? 7 : 0x17 });
  }

  write(to: Spot, px: Uint8Array | Uint8ClampedArray, w: number, h: number) {
    this.dev.queue.writeTexture({ texture: to.tex, mipLevel: to.level, origin: [to.x, to.y, to.layer] }, px, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, 1]);
  }

  begin(): Batch {
    const dev = this.dev, W = this.words, signed = new Int32Array(W.buffer);
    const enc = dev.createCommandEncoder({ label: LABEL });
    const judged: { texels: number; mask: number }[] = [], groups = new Map<Any, Any[]>();
    let steps: Step[] = [], n = 0, at = 0;
    const job = () => { if (n >= JOBS) throw new Error('tmaps batch full'); return n++; };
    const flush = () => {
      if (!steps.length) return;
      const pass = enc.beginComputePass({ label: LABEL });
      pass.setPipeline(this.pipe);
      for (const s of steps) { pass.setBindGroup(0, s.group); pass.setBindGroup(1, this.jobGroup, [s.job * STRIDE]); pass.dispatchWorkgroups(Math.ceil(s.across / 8), Math.ceil(s.rows / 8)); }
      pass.end();
      for (const s of steps) enc.copyBufferToTexture({ buffer: this.out, offset: s.at * 16, bytesPerRow: s.pitch * 16, rowsPerImage: s.rows },
        { texture: s.to.tex, mipLevel: s.to.level, origin: [s.to.x, s.to.y, s.to.layer] }, [s.across * 4, s.rows * 4, 1]);
      steps = []; at = 0;
    };
    const groupOf = ({ tex, level }: Spot) => {
      let g = groups.get(tex);
      if (!g) groups.set(tex, (g = []));
      return (g[level] ??= dev.createBindGroup({ layout: this.layouts[0], entries: [
        { binding: 0, resource: tex.createView({ dimension: '2d-array', baseMipLevel: level, mipLevelCount: 1 }) },
        { binding: 1, resource: { buffer: this.out } }, { binding: 2, resource: { buffer: this.errs } },
      ] }));
    };
    const view = ({ tex, level, layer }: Spot) => tex.createView({ dimension: '2d', baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 });
    return {
      code: (from, to, w, h, judge) => {
        const across = Math.ceil(w / 4), down = Math.ceil(h / 4), pitch = Math.ceil(across / 16) * 16;
        let slot = UNJUDGED;
        if (judge !== undefined) { slot = judged.length; if (slot >= SLOTS) throw new Error('tmaps batch full'); judged.push({ texels: across * down * 16, mask: judge }); }
        const flags = (from.tex.format === 'rgba8unorm-srgb' ? 1 : 0) | 2, group = groupOf(from);
        for (let row = 0; row < down;) {
          if (at + pitch > ROOM) throw new Error('tmaps batch full');
          const rows = Math.min(down - row, Math.floor((ROOM - at) / pitch)), j = job();
          W.set([from.x + w, from.y + h, across, rows, row, pitch, at, slot, flags, from.layer, from.x, from.y], (j * STRIDE) / 4);
          steps.push({ group, job: j, across, rows, at, pitch, to: { ...to, y: to.y + row * 4 } });
          at += rows * pitch; row += rows;
        }
      },
      unpack: (a, b, w, h) => {
        flush();
        const j = job();
        signed[(j * STRIDE) / 4] = a.x - b.x; signed[(j * STRIDE) / 4 + 1] = a.y - b.y;
        const pass = enc.beginRenderPass({ colorAttachments: [{ view: view(b), loadOp: 'load', storeOp: 'store' }] });
        pass.setPipeline(this.draws.get(b.tex.format));
        pass.setBindGroup(0, dev.createBindGroup({ layout: this.layouts[2], entries: [{ binding: 0, resource: view(a) }, { binding: 1, resource: { buffer: this.jobs, size: 16 } }] }), [j * STRIDE]);
        pass.setScissorRect(b.x, b.y, w, h);
        pass.draw(3); pass.end();
      },
      shrink: (tex) => { flush(); this.grow(tex, enc); },
      end: async () => {
        flush();
        let back: Any = null;
        if (judged.length) {
          back = this.spare.pop() ?? dev.createBuffer({ size: SLOTS * 16, usage: MAP_READ | DST });
          enc.copyBufferToBuffer(this.errs, 0, back, 0, judged.length * 16);
          enc.clearBuffer(this.errs, 0, judged.length * 16);
        }
        dev.pushErrorScope('validation'); dev.pushErrorScope('out-of-memory');
        if (n) dev.queue.writeBuffer(this.jobs, 0, W, 0, (n * STRIDE) / 4);
        dev.queue.submit([enc.finish()]);
        const scopes = Promise.all([dev.popErrorScope(), dev.popErrorScope()]);
        let got: Float64Array | null = null;
        if (back) {
          await back.mapAsync(MAP_READ);
          got = Float64Array.from(new Uint32Array(back.getMappedRange(0, judged.length * 16)), (v) => v * 16);
          back.unmap(); this.spare.push(back);
        }
        const bad = (await scopes).find(Boolean);
        if (bad) throw new Error(bad.message);
        return judged.map((q, i) => fidelity(got!.subarray(i * 4, i * 4 + 4), q.texels, q.mask));
      },
    };
  }
}
