
import { KERNEL_WGSL, UNJUDGED } from '../../../core/slim/kernel-wgsl.ts';


type Any = any;

export interface Rect { layer: number; x: number; y: number; w: number; h: number }

export interface Job {
  from: Rect; to: Rect;
  levels: number;
  glow: readonly number[] | null;
}
export interface Errors {
  raw: number[];
  lit: number[];
  shining: number;
}
export interface Coder { code(plain: Any, blocks: Any, jobs: Job[]): Promise<Errors[]> }

export const ROOM = 1 << 17;
export const CELLS = 48;
const JOBS = 512, STRIDE = 256, SUMS = 8;
const MAP_READ = 1, SRC = 4, DST = 8, UNIFORM = 0x40, STORAGE = 0x80;

const pitchOf = (w: number) => Math.ceil(w / 64) * 16;
export function roomFor(w: number, h: number, levels: number) {
  let n = 0;
  for (let l = 0; l < levels; l++) n += pitchOf(w >> l) * (h >> (l + 2));
  return n;
}


const GLOW =   `
var<private> Q: array<vec3f, 16>;
var<workgroup> shone: array<atomic<u32>, 4>;
fn light(c: vec3f) -> vec3f { let v = c / 255.; return select(pow((v + 0.055) / 1.055, vec3f(2.4)), v / 12.92, v <= vec3f(0.04045)); }
fn shown(v: vec3f) -> vec3f { return 255. * select(1.055 * pow(v, vec3f(1. / 2.4)) - 0.055, v * 12.92, v <= vec3f(0.0031308)); }
fn shine(exact: bool) {
  var sum = vec3f(0.); var on = 0u;
  for (var i = 0u; i < 16u; i++) {
    let p = P[i].xyz;
    if (max(p.x, max(p.y, p.z)) > 4.) { on++; }
    if (!exact) { let d = shown(light(p) * job.gain.xyz) - shown(light(Q[i]) * job.gain.xyz); sum += d * d; }
  }
  let s = vec3u(min(sum, vec3f(1e6)) + 0.5);
  if (s.x > 0u) { atomicAdd(&shone[0], s.x); }
  if (s.y > 0u) { atomicAdd(&shone[1], s.y); }
  if (s.z > 0u) { atomicAdd(&shone[2], s.z); }
  if (on > 0u) { atomicAdd(&shone[3], on); }
}
`;
const MAIN =   `
  if (job.slot < UNJUDGED) { shine(dot(lost, ALL) == 0.); }`;
const TAIL =   `
  if (li < 4u && job.slot < UNJUDGED) {
    let s = atomicLoad(&shone[li]);
    let v = select((s + 8u) >> 4u, s, li == 3u);
    if (v > 0u) { atomicAdd(&errs[job.slot * 8u + 4u + li], v); }
  }
}
`;

const EDITS: [string, string][] = [
  ['  layer: u32,\n', '  layer: u32,\n  origin: vec2u,\n  gain: vec4f,\n'],
  ['fn encode() -> vec4f {', `${GLOW}fn encode() -> vec4f {`],
  ['    let f = vec4f(e.xyz * (P[i].w / 255.), e.w);\n    sum += f * f;', '    Q[i] = P[i].xyz - e.xyz;\n    sum += e * e;'],
  ['if (cover) { e = vec4f(e.xyz * (mu.w / 255.), e.w); }', 'if (cover) { for (var i = 0u; i < 16u; i++) { Q[i] = a.xyz; } }'],
  ['let o = vec2u(id.x, id.y + job.first) * 4u;', 'let o = vec2u(id.x, id.y + job.first) * 4u + job.origin;'],
  ['let e = vec4u(encode() + 0.5);', `let lost = encode();\n    let e = vec4u(lost + 0.5);${MAIN}`],
  ['errs[job.slot * 4u + li]', 'errs[job.slot * 8u + li]'],
];

export function placed(code: string) {
  let out = code.trimEnd();
  if (!out.endsWith('}')) return null;
  for (const [a, b] of EDITS) { if (!out.includes(a)) return null; out = out.replace(a, b); }
  return out.slice(0, -1) + TAIL;
}

interface Step { level: number; job: number; across: number; rows: number; at: number; pitch: number; x: number; y: number; layer: number }

export class GpuCoder implements Coder {
  private dev: Any; private pipe: Any; private layout: Any;
  private jobs: Any; private out: Any; private sums: Any; private back: Any; private jobGroup: Any;
  private words = new Uint32Array((JOBS * STRIDE) / 4);
  private floats = new Float32Array(this.words.buffer);
  private groups = new WeakMap<object, Any[]>();

  private constructor(dev: Any, pipe: Any, layouts: Any[]) {
    this.dev = dev; this.pipe = pipe; this.layout = layouts[0];
    this.jobs = dev.createBuffer({ size: JOBS * STRIDE, usage: UNIFORM | DST });
    this.out = dev.createBuffer({ size: ROOM * 16, usage: STORAGE | SRC });
    this.sums = dev.createBuffer({ size: CELLS * SUMS * 4, usage: STORAGE | SRC | DST });
    this.back = dev.createBuffer({ size: CELLS * SUMS * 4, usage: MAP_READ | DST });
    this.jobGroup = dev.createBindGroup({ layout: layouts[1], entries: [{ binding: 0, resource: { buffer: this.jobs, size: 64 } }] });
  }

  static async open(dev: Any): Promise<GpuCoder> {
    const code = placed(KERNEL_WGSL);
    if (!code) throw new Error('encoder changed');
    const C = 4;
    const layouts = [
      dev.createBindGroupLayout({ entries: [
        { binding: 0, visibility: C, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 1, visibility: C, buffer: { type: 'storage' } },
        { binding: 2, visibility: C, buffer: { type: 'storage' } },
      ] }),
      dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: C, buffer: { type: 'uniform', hasDynamicOffset: true } }] }),
    ];
    const module = dev.createShaderModule({ label: 'signage.blocks', code });
    const pipe = await dev.createComputePipelineAsync({ label: 'signage.blocks', layout: dev.createPipelineLayout({ bindGroupLayouts: layouts }), compute: { module, entryPoint: 'main' } });
    return new GpuCoder(dev, pipe, layouts);
  }

  private group(plain: Any, level: number) {
    let g = this.groups.get(plain);
    if (!g) this.groups.set(plain, (g = []));
    return (g[level] ??= this.dev.createBindGroup({ layout: this.layout, entries: [
      { binding: 0, resource: plain.createView({ dimension: '2d-array', baseMipLevel: level, mipLevelCount: 1 }) },
      { binding: 1, resource: { buffer: this.out } },
      { binding: 2, resource: { buffer: this.sums } },
    ] }));
  }

  async code(plain: Any, blocks: Any, jobs: Job[]): Promise<Errors[]> {
    const dev = this.dev, W = this.words, F = this.floats, steps: Step[] = [];
    let at = 0;
    jobs.forEach(({ from, to, levels, glow }, i) => {
      for (let l = 0; l < levels; l++) {
        const w = to.w >> l, h = to.h >> l, across = w >> 2, rows = h >> 2, pitch = pitchOf(w), x = from.x >> l, y = from.y >> l;
        const judge = l === 0 && !!glow, o = (steps.length * STRIDE) / 4;
        if (steps.length >= JOBS) throw new Error('too many cells at once');
        W.set([x + w, y + h, across, rows, 0, pitch, at, l ? UNJUDGED : i, judge ? 6 : 2, from.layer, x, y], o);
        F.set(judge ? [glow![0], glow![1], glow![2], 0] : [0, 0, 0, 0], o + 12);
        steps.push({ level: l, job: steps.length, across, rows, at, pitch, x: to.x >> l, y: to.y >> l, layer: to.layer });
        at += rows * pitch;
      }
    });
    if (at > ROOM || jobs.length > CELLS) throw new Error('too many cells at once');
    const size = jobs.length * SUMS * 4;
    dev.pushErrorScope('validation'); dev.pushErrorScope('out-of-memory');
    let scopes: Promise<Any[]>;
    try {
      dev.queue.writeBuffer(this.jobs, 0, W, 0, (steps.length * STRIDE) / 4);
      const enc = dev.createCommandEncoder({ label: 'signage.blocks' });
      enc.clearBuffer(this.sums, 0, size);
      const pass = enc.beginComputePass({ label: 'signage.blocks' });
      pass.setPipeline(this.pipe);
      for (const s of steps) {
        pass.setBindGroup(0, this.group(plain, s.level));
        pass.setBindGroup(1, this.jobGroup, [s.job * STRIDE]);
        pass.dispatchWorkgroups(Math.ceil(s.across / 8), Math.ceil(s.rows / 8));
      }
      pass.end();
      for (const s of steps) enc.copyBufferToTexture({ buffer: this.out, offset: s.at * 16, bytesPerRow: s.pitch * 16, rowsPerImage: s.rows },
        { texture: blocks, mipLevel: s.level, origin: [s.x, s.y, s.layer] }, [s.across * 4, s.rows * 4, 1]);
      enc.copyBufferToBuffer(this.sums, 0, this.back, 0, size);
      dev.queue.submit([enc.finish()]);
    } finally { scopes = Promise.all([dev.popErrorScope(), dev.popErrorScope()]); }
    const bad = (await scopes).find(Boolean);
    if (bad) throw new Error(bad.message);
    await this.back.mapAsync(MAP_READ, 0, size);
    const got = Array.from(new Uint32Array(this.back.getMappedRange(0, size)));
    this.back.unmap();
    return jobs.map((_, i) => {
      const v = got.slice(i * SUMS, i * SUMS + SUMS), e = v.map((n) => n * 16);
      return { raw: e.slice(0, 4), lit: e.slice(4, 7), shining: v[7] };
    });
  }
}
