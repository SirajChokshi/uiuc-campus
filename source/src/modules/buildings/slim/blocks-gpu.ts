
import { fidelity, type Shape } from '../../../core/slim/compress-gpu.ts';


type Any = any;

export const GAIN = 4;
export const MOST_FIXES = 2;
const BATCH = 8;
const USAGE = 1 | 2 | 4, TARGET = 0x10, MAP_READ = 1;
const LABEL = 'buildings.blocks';
const side = (n: number, l: number) => Math.max(1, n >> l);
const cells = (n: number, l: number) => Math.ceil(side(n, l) / 4) * 4;

export interface Stored { blocks: Any; layer: number; fixes?: Any; fix: number[] }

const DRAW =   `
struct Job { layer: i32, a: i32, b: i32, src: i32 }
@group(0) @binding(0) var blocks: texture_2d_array<f32>;
@group(0) @binding(1) var fixes: texture_2d_array<f32>;
@group(0) @binding(2) var<uniform> job: Job;
@group(0) @binding(3) var plain: texture_2d_array<f32>;
const GAIN = ${GAIN}.;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }

fn bytes(v: vec4f) -> vec4f { return floor(v * 255. + 0.5); }
fn now(p: vec2i) -> vec4f {
  var v = bytes(textureLoad(blocks, p, job.layer, 0));
  if (job.a >= 0) { v += (bytes(textureLoad(fixes, p, job.a, 0)) - 128.) / GAIN; }
  if (job.b >= 0) { v += (bytes(textureLoad(fixes, p, job.b, 0)) - 128.) / GAIN; }
  return clamp(v, vec4f(0.), vec4f(255.));
}
@fragment fn show(@builtin(position) q: vec4f) -> @location(0) vec4f { return floor(now(vec2i(q.xy)) + 0.5) / 255.; }
@fragment fn lose(@builtin(position) q: vec4f) -> @location(0) vec4f {
  let p = vec2i(q.xy);
  let d = bytes(textureLoad(plain, p, job.src, 0)) - now(p);
  return clamp(floor(128. + d * GAIN + 0.5), vec4f(0.), vec4f(255.)) / 255.;
}
`;

const JUDGE =   `
struct Job { size: u32, layer: u32, src: u32, slot: u32 }
@group(0) @binding(0) var shown: texture_2d_array<f32>;
@group(0) @binding(1) var plain: texture_2d_array<f32>;
@group(0) @binding(2) var<uniform> job: Job;
@group(0) @binding(3) var<storage, read_write> errs: array<atomic<u32>>;
var<workgroup> tally: array<atomic<u32>, 4>;
@compute @workgroup_size(8, 8) fn judge(@builtin(global_invocation_id) id: vec3u, @builtin(local_invocation_index) li: u32) {
  if (id.x < job.size && id.y < job.size) {
    let p = vec2i(id.xy);
    let d = floor(textureLoad(plain, p, i32(job.src), 0) * 255. + 0.5) - floor(textureLoad(shown, p, i32(job.layer), 0) * 255. + 0.5);
    let e = vec4u(d * d + 0.5);
    for (var c = 0u; c < 4u; c++) { if (e[c] > 0u) { atomicAdd(&tally[c], e[c]); } }
  }
  workgroupBarrier();
  if (li < 4u) {
    let s = atomicLoad(&tally[li]) >> 4u;
    if (s > 0u) { atomicAdd(&errs[job.slot * 4u + li], s); }
  }
}
`;

interface Draw { s: Stored; level: number; src: number; to: Any; at: number }

export class BlockWork {
  private dev: Any; private n: number; private levels: number;
  private show: Any; private mend: Any; private sum: Any;

  private constructor(dev: Any, s: Shape, [show, lose, sum]: Any[]) {
    this.dev = dev; this.n = s.width; this.levels = s.levels;
    this.show = show; this.mend = lose; this.sum = sum;
  }

  static async open(dev: Any, s: Shape) {
    const draw = dev.createShaderModule({ label: LABEL, code: DRAW }), judge = dev.createShaderModule({ label: LABEL, code: JUDGE });
    const render = (entryPoint: string) => dev.createRenderPipelineAsync({ label: LABEL, layout: 'auto', vertex: { module: draw, entryPoint: 'vs' }, fragment: { module: draw, entryPoint, targets: [{ format: 'rgba8unorm' }] } });
    return new BlockWork(dev, s, await Promise.all([render('show'), render('lose'), dev.createComputePipelineAsync({ label: LABEL, layout: 'auto', compute: { module: judge, entryPoint: 'judge' } })]));
  }

  private view(t: Any, level: number) { return t.createView({ dimension: '2d-array', baseMipLevel: level, mipLevelCount: 1 }); }
  private target(layers: number, levels = 1) { return this.dev.createTexture({ label: LABEL, size: [this.n, this.n, layers], mipLevelCount: levels, format: 'rgba8unorm', usage: USAGE | TARGET }); }

  private submit(params: number[][], f: (enc: Any, slot: (i: number) => Any) => void) {
    const words = new Int32Array(params.length * 64);
    params.forEach((p, i) => words.set(p, i * 64));
    const buf = this.dev.createBuffer({ label: LABEL, size: words.byteLength, usage: 0x40 | 8 });
    this.dev.queue.writeBuffer(buf, 0, words);
    const enc = this.dev.createCommandEncoder({ label: LABEL });
    f(enc, (i) => ({ buffer: buf, offset: i * 256, size: 16 }));
    this.dev.queue.submit([enc.finish()]);
    buf.destroy();
  }

  private static args({ s, src }: Draw) { return [s.layer, s.fix[0] ?? -1, s.fix[1] ?? -1, src]; }

  private draw(enc: Any, d: Draw, slot: Any, into: number, plain?: Any) {
    const pipe = plain ? this.mend : this.show, { s, level } = d;
    const entries = [this.view(s.blocks, level), this.view(s.fixes ?? s.blocks, level), slot, ...(plain ? [this.view(plain, level)] : [])].map((resource, binding) => ({ binding, resource }));
    const view = d.to.createView({ dimension: '2d', baseMipLevel: into, mipLevelCount: 1, baseArrayLayer: d.at, arrayLayerCount: 1 });
    const pass = enc.beginRenderPass({ label: LABEL, colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(pipe);
    pass.setBindGroup(0, this.dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries }));
    pass.draw(3);
    pass.end();
  }

  private buffer(size: number, usage: number) { return this.dev.createBuffer({ label: LABEL, size, usage }); }
  private async fetch(buf: Any) {
    await buf.mapAsync(MAP_READ);
    const got = buf.getMappedRange().slice(0);
    buf.destroy();
    return got;
  }

  async judge(plain: Any, list: { s: Stored; of: number; level: number }[]) {
    const all: number[] = [], scratch = this.target(Math.min(BATCH, list.length));
    try {
      for (let i = 0; i < list.length; i += BATCH) {
        const part = list.slice(i, i + BATCH), size = part.length * 16;
        const draws = part.map(({ s, of, level }, at): Draw => ({ s, level, src: of, to: scratch, at }));
        const errs = this.buffer(size, 0x80 | 4), back = this.buffer(size, MAP_READ | 8);
        const sent = this.guarded(() => this.submit([...draws.map(BlockWork.args), ...draws.map((d) => [side(this.n, d.level), d.at, d.src, d.at])], (enc, slot) => {
          draws.forEach((d, k) => this.draw(enc, d, slot(k), 0));
          const pass = enc.beginComputePass({ label: LABEL }), shown = this.view(scratch, 0);
          pass.setPipeline(this.sum);
          draws.forEach((d, k) => {
            const entries = [shown, this.view(plain, d.level), slot(draws.length + k), { buffer: errs }].map((resource, binding) => ({ binding, resource }));
            pass.setBindGroup(0, this.dev.createBindGroup({ layout: this.sum.getBindGroupLayout(0), entries }));
            const g = Math.ceil(side(this.n, d.level) / 8);
            pass.dispatchWorkgroups(g, g);
          });
          pass.end();
          enc.copyBufferToBuffer(errs, 0, back, 0, size);
        }));
        errs.destroy();
        try { await sent; } catch (err) { back.destroy(); throw err; }
        const e = Float64Array.from(new Uint32Array(await this.fetch(back)), (v) => v * 16);
        part.forEach(({ level }, k) => all.push(fidelity(e.subarray(k * 4, k * 4 + 4), side(this.n, level) ** 2, 15)));
      }
    } finally { scratch.destroy(); }
    return all;
  }

  lose(plain: Any, list: { s: Stored; of: number }[]) {
    const to = this.target(list.length, this.levels), draws: Draw[] = [];
    for (let level = 0; level < this.levels; level++) list.forEach(({ s, of }, at) => draws.push({ s, level, src: of, to, at }));
    this.submit(draws.map(BlockWork.args), (enc, slot) => draws.forEach((d, k) => this.draw(enc, d, slot(k), d.level, plain)));
    return to;
  }

  async unpack(s: Stored) {
    const n = this.n, to = this.target(1), back = this.buffer(n * n * 4, MAP_READ | 8), d: Draw = { s, level: 0, src: 0, to, at: 0 };
    this.submit([BlockWork.args(d)], (enc, slot) => {
      this.draw(enc, d, slot(0), 0);
      enc.copyTextureToBuffer({ texture: to }, { buffer: back, bytesPerRow: n * 4 }, [n, n, 1]);
    });
    to.destroy();
    return new Uint8Array(await this.fetch(back));
  }

  make(layers: number, label = LABEL) {
    return this.dev.createTexture({ label, size: [this.n, this.n, layers], mipLevelCount: this.levels, format: 'bc7-rgba-unorm', usage: USAGE });
  }

  copy(from: Any, to: Any, at: number, layers: number) {
    const enc = this.dev.createCommandEncoder({ label: LABEL });
    for (let l = 0; l < this.levels; l++) enc.copyTextureToTexture({ texture: from, mipLevel: l }, { texture: to, mipLevel: l, origin: [0, 0, at] }, [cells(this.n, l), cells(this.n, l), layers]);
    this.dev.queue.submit([enc.finish()]);
  }

  async guarded<T>(f: () => T): Promise<T> {
    this.dev.pushErrorScope('validation'); this.dev.pushErrorScope('out-of-memory');
    let got: T;
    try { got = f(); } catch (err) { void this.dev.popErrorScope(); void this.dev.popErrorScope(); throw err; }
    const bad = (await Promise.all([this.dev.popErrorScope(), this.dev.popErrorScope()])).find(Boolean);
    if (bad) throw new Error(bad.message);
    return got;
  }
}
