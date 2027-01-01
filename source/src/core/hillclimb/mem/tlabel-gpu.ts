
import { fidelity } from '../../slim/compress-gpu.ts';
import { KERNEL_WGSL, UNJUDGED } from '../../slim/kernel-wgsl.ts';


type Any = any;

export interface At { tex: Any; level: number; x: number; y: number; layer: number }
export const at = (tex: Any, level = 0, x = 0, y = 0, layer = 0): At => ({ tex, level, x, y, layer });

export interface Judge {
  mask: number;
  covered: boolean;
}

export interface Work {
  code(from: At, to: At, w: number, h: number, judge?: Judge): void;
  unpack(from: At, to: At, w: number, h: number): void;
  halve(to: At, w: number, h: number): void;
  copy(from: At, to: At, w: number, h: number): void;
  fits(n: number): boolean;
  end(): Promise<number[]>;
}

export interface Coder {
  begin(): Work;
  make(w: number, h: number, layers: number, levels: number, format: string, label: string): Any;
  write(to: At, px: Uint8Array | Uint8ClampedArray, w: number, h: number): void;
}

const ROOM = 1 << 16, STEPS = 1024, STRIDE = 256, SLOTS = 256;
const COPY_SRC = 1, COPY_DST = 2, SAMPLED = 4, TARGET = 16;
const MAP_READ = 1, BUF_SRC = 4, BUF_DST = 8, UNIFORM = 0x40, STORAGE = 0x80;
const PLAIN = ['rgba8unorm-srgb', 'rgba8unorm'];

const LAYER = '  layer: u32,\n', ORIGIN = 'let o = vec2u(id.x, id.y + job.first) * 4u;';
export function shifted(code: string) {
  if (!code.includes(LAYER) || !code.includes(ORIGIN)) return null;
  return code.replace(LAYER, `${LAYER}  origin: vec2u,\n`).replace(ORIGIN, 'let o = vec2u(id.x, id.y + job.first) * 4u + job.origin;');
}

const DRAW =   `
@group(0) @binding(0) var src: texture_2d<f32>;
struct V { @builtin(position) p: vec4f, @location(0) @interpolate(flat) d: vec2i }
@vertex fn vs(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> V {
  return V(vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.), vec2i(i32(n & 65535u), i32(n >> 16u)) - 32768);
}
@fragment fn unpack(v: V) -> @location(0) vec4f { return textureLoad(src, vec2i(v.p.xy) + v.d, 0); }
@fragment fn halve(v: V) -> @location(0) vec4f {
  let q = vec2i(v.p.xy) * 2;
  let last = vec2i(textureDimensions(src)) - 1;
  return 0.25 * (textureLoad(src, q, 0) + textureLoad(src, min(q + vec2i(1, 0), last), 0) + textureLoad(src, min(q + vec2i(0, 1), last), 0) + textureLoad(src, min(q + 1, last), 0));
}`;

interface Job { group: Any; n: number; across: number; rows: number; at: number; pitch: number; to: At }

export class GpuCoder implements Coder {
  private dev: Any; private pipe: Any; private layouts: Any[];
  private draws = new Map<string, { unpack: Any; halve: Any }>();
  private steps: Any; private out: Any; private errs: Any; private stepGroup: Any;
  private words = new Uint32Array((STEPS * STRIDE) / 4);
  private spare: Any[] = [];
  private views = new WeakMap<object, Map<number, Any>>();

  private constructor(dev: Any, pipe: Any, layouts: Any[]) {
    this.dev = dev; this.pipe = pipe; this.layouts = layouts;
    this.steps = dev.createBuffer({ size: STEPS * STRIDE, usage: UNIFORM | BUF_DST });
    this.out = dev.createBuffer({ size: ROOM * 16, usage: STORAGE | BUF_SRC });
    this.errs = dev.createBuffer({ size: SLOTS * 16, usage: STORAGE | BUF_SRC | BUF_DST });
    this.stepGroup = dev.createBindGroup({ layout: layouts[1], entries: [{ binding: 0, resource: { buffer: this.steps, size: 64 } }] });
  }

  static async open(dev: Any): Promise<GpuCoder> {
    const code = shifted(KERNEL_WGSL);
    if (!code) throw new Error('encoder changed');
    const COMPUTE = 4, FRAGMENT = 2;
    const layouts = [
      dev.createBindGroupLayout({ entries: [
        { binding: 0, visibility: COMPUTE, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 1, visibility: COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: COMPUTE, buffer: { type: 'storage' } },
      ] }),
      dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } }] }),
      dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: FRAGMENT, texture: { sampleType: 'float' } }] }),
    ];
    const module = dev.createShaderModule({ label: 'tlabel.code', code });
    const draw = dev.createShaderModule({ label: 'tlabel.draw', code: DRAW });
    const layout = dev.createPipelineLayout({ bindGroupLayouts: [layouts[2]] });
    const pass = (entryPoint: string, format: string) => dev.createRenderPipelineAsync({ label: 'tlabel.draw', layout, vertex: { module: draw, entryPoint: 'vs' }, fragment: { module: draw, entryPoint, targets: [{ format }] } });
    const [pipe, ...made] = await Promise.all([
      dev.createComputePipelineAsync({ label: 'tlabel.code', layout: dev.createPipelineLayout({ bindGroupLayouts: [layouts[0], layouts[1]] }), compute: { module, entryPoint: 'main' } }),
      ...PLAIN.flatMap((f) => [pass('unpack', f), pass('halve', f)]),
    ]);
    const c = new GpuCoder(dev, pipe, layouts);
    PLAIN.forEach((f, i) => c.draws.set(f, { unpack: made[i * 2], halve: made[i * 2 + 1] }));
    return c;
  }

  make(w: number, h: number, layers: number, levels: number, format: string, label: string) {
    return this.dev.createTexture({ label, size: [w, h, layers], mipLevelCount: levels, format, usage: COPY_SRC | COPY_DST | SAMPLED | (format.startsWith('bc') ? 0 : TARGET) });
  }

  write(to: At, px: Uint8Array | Uint8ClampedArray, w: number, h: number) {
    this.dev.queue.writeTexture({ texture: to.tex, mipLevel: to.level, origin: [to.x, to.y, to.layer] }, px, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, 1]);
  }

  private cached(tex: Any, key: number, make: () => Any) {
    let m = this.views.get(tex);
    if (!m) this.views.set(tex, (m = new Map()));
    let v = m.get(key);
    if (!v) m.set(key, (v = make()));
    return v;
  }
  private view(a: At) {
    return this.cached(a.tex, a.level * 1024 + a.layer, () => a.tex.createView({ dimension: '2d', baseMipLevel: a.level, mipLevelCount: 1, baseArrayLayer: a.layer, arrayLayerCount: 1 }));
  }
  private source(a: At) {
    return this.cached(a.tex, 1e6 + a.level * 1024 + a.layer, () => this.dev.createBindGroup({ layout: this.layouts[2], entries: [{ binding: 0, resource: this.view(a) }] }));
  }
  private input(a: At) {
    return this.cached(a.tex, 2e6 + a.level, () => this.dev.createBindGroup({ layout: this.layouts[0], entries: [
      { binding: 0, resource: a.tex.createView({ dimension: '2d-array', baseMipLevel: a.level, mipLevelCount: 1 }) },
      { binding: 1, resource: { buffer: this.out } }, { binding: 2, resource: { buffer: this.errs } },
    ] }));
  }

  begin(): Work {
    const dev = this.dev, W = this.words;
    dev.pushErrorScope('validation'); dev.pushErrorScope('out-of-memory');
    const enc = dev.createCommandEncoder({ label: 'tlabel' });
    enc.clearBuffer(this.errs);
    const judged: { texels: number; mask: number }[] = [];
    let jobs: Job[] = [], n = 0, used = 0;
    const flush = () => {
      if (!jobs.length) return;
      const pass = enc.beginComputePass({ label: 'tlabel' });
      pass.setPipeline(this.pipe);
      for (const j of jobs) { pass.setBindGroup(0, j.group); pass.setBindGroup(1, this.stepGroup, [j.n * STRIDE]); pass.dispatchWorkgroups(Math.ceil(j.across / 8), Math.ceil(j.rows / 8)); }
      pass.end();
      for (const j of jobs) enc.copyBufferToTexture({ buffer: this.out, offset: j.at * 16, bytesPerRow: j.pitch * 16, rowsPerImage: j.rows },
        { texture: j.to.tex, mipLevel: j.to.level, origin: [j.to.x, j.to.y, j.to.layer] }, [j.across * 4, j.rows * 4, 1]);
      jobs = []; used = 0;
    };
    const draw = (kind: 'unpack' | 'halve', from: At, to: At, w: number, h: number) => {
      flush();
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: this.view(to), loadOp: 'load', storeOp: 'store' }] });
      pass.setPipeline(this.draws.get(to.tex.format)![kind]);
      pass.setBindGroup(0, this.source(from));
      pass.setScissorRect(to.x, to.y, w, h);
      const dx = kind === 'unpack' ? from.x - to.x : 0, dy = kind === 'unpack' ? from.y - to.y : 0;
      pass.draw(3, 1, 0, ((dx + 32768) | ((dy + 32768) << 16)) >>> 0);
      pass.end();
    };
    return {
      fits: (k) => n + k <= STEPS && judged.length + 1 < SLOTS,
      code: (from, to, w, h, judge) => {
        const across = Math.ceil(w / 4), down = Math.ceil(h / 4), pitch = Math.ceil(across / 16) * 16;
        let slot = UNJUDGED;
        if (judge) { slot = judged.length; judged.push({ texels: across * down * 16, mask: judge.mask }); }
        const flags = (from.tex.format === 'rgba8unorm-srgb' ? 1 : 0) | (judge?.covered ? 4 : 0), group = this.input(from);
        for (let row = 0; row < down;) {
          if (used + pitch > ROOM) flush();
          if (n >= STEPS) throw new Error('tlabel batch full');
          const rows = Math.min(down - row, Math.floor((ROOM - used) / pitch));
          W.set([from.x + w, from.y + h, across, rows, row, pitch, used, slot, flags, from.layer, from.x, from.y], (n * STRIDE) / 4);
          jobs.push({ group, n: n++, across, rows, at: used, pitch, to: { ...to, y: to.y + row * 4 } });
          used += rows * pitch; row += rows;
        }
      },
      unpack: (from, to, w, h) => draw('unpack', from, to, w, h),
      halve: (to, w, h) => draw('halve', { ...to, level: to.level - 1 }, to, w, h),
      copy: (a, b, w, h) => {
        flush();
        enc.copyTextureToTexture({ texture: a.tex, mipLevel: a.level, origin: [a.x, a.y, a.layer] }, { texture: b.tex, mipLevel: b.level, origin: [b.x, b.y, b.layer] }, [w, h, 1]);
      },
      end: () => {
        flush();
        const size = judged.length * 16;
        const back = size ? this.spare.pop() ?? dev.createBuffer({ size: SLOTS * 16, usage: MAP_READ | BUF_DST }) : null;
        if (back) enc.copyBufferToBuffer(this.errs, 0, back, 0, size);
        if (n) dev.queue.writeBuffer(this.steps, 0, W, 0, (n * STRIDE) / 4);
        dev.queue.submit([enc.finish()]);
        const scopes = Promise.all([dev.popErrorScope(), dev.popErrorScope()]);
        const read: Promise<number[]> = back ? back.mapAsync(MAP_READ, 0, size).then(() => {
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
