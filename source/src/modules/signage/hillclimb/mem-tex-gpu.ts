import type { Encoder } from '../../../core/slim/compress.ts';
import { GpuEncoder } from '../../../core/slim/compress-gpu.ts';
import { KERNEL_WGSL, UNJUDGED } from '../../../core/slim/kernel-wgsl.ts';
import { DRAWN, SUMS, fidelityOf, type Sign } from './mem-tex-glow.ts';


type Any = any;

export interface Cut { from: Any; level: number; x: number; y: number; w: number; h: number; to: Any; toLevel: number; tx: number; ty: number }

export interface Coder {
  encoder: Encoder;
  judge(raw: Any, blocks: Any, signs: Sign[], alpha: boolean, at?: [number, number], level?: number): Promise<number[]>;
  read(raw: Any, blocks: Any, x: number, y: number, w: number, h: number, at?: [number, number], level?: number): Promise<{ src: Uint8Array; got: Uint8Array; blocks: Uint8Array }>;
  write(blocks: Any, x: number, y: number, w: number, h: number, data: Uint8Array, level?: number): void;
  now(cuts: Cut[]): void;
  unpack(blocks: Any, raw: Any, levels: number, first?: number): void;
  guarded(f: () => void): Promise<void>;
}

const JUDGE =   `
struct Job { rect: vec4u, back: vec4f, gain: f32, flags: u32, slot: u32, pad: u32 }
@group(0) @binding(0) var raw: texture_2d<f32>;
@group(0) @binding(1) var got: texture_2d<f32>;
@group(0) @binding(2) var<storage, read> jobs: array<Job>;
@group(0) @binding(3) var<storage, read> tiles: array<vec4u>;
@group(0) @binding(4) var<storage, read_write> sums: array<atomic<u32>>;
@group(0) @binding(5) var<uniform> shift: vec4i;
var<workgroup> tally: array<atomic<u32>, ${SUMS}>;

fn srgb(c: vec3f) -> vec3f { return select(1.055 * pow(max(c, vec3f(0.)), vec3f(1. / 2.4)) - 0.055, c * 12.92, c <= vec3f(0.0031308)); }
fn glow(c: vec3f, j: Job) -> vec3f {
  var k = j.gain;
  if (j.back.w <= 1.001) {
    let span = 0.03 + (max(max(j.back.x, j.back.y), j.back.z) + min(min(j.back.x, j.back.y), j.back.z)) * 0.12;
    k *= mix(j.back.w, 1., smoothstep(span * 0.4, span * 1.5 + 0.04, length(c - j.back.xyz)));
  }
  return 255. * srgb(min(c * k, vec3f(1.)));
}

fn add(c: u32, v: f32) { let s = u32(v + 0.5); if (s > 0u) { atomicAdd(&tally[c], s); } }

@compute @workgroup_size(8, 8)
fn main(@builtin(workgroup_id) wg: vec3u, @builtin(num_workgroups) nw: vec3u, @builtin(local_invocation_id) l: vec3u, @builtin(local_invocation_index) li: u32) {
  let k = wg.y * nw.x + wg.x;
  let live = k < arrayLength(&tiles);
  let t = tiles[min(k, arrayLength(&tiles) - 1u)];
  let j = jobs[t.z];
  if (live) {
    var e = vec3f(0.); var al = 0.; var g = vec3f(0.); var n = 0u;
    // Each invocation takes a 4x4 patch.
    for (var i = 0u; i < 16u; i++) {
      let p = t.xy + l.xy * 4u + vec2u(i & 3u, i >> 2u);
      if (p.x < j.rect.z && p.y < t.y + t.w) {
        let q = vec2i(p + j.rect.xy);
        let a = textureLoad(raw, q, 0); let b = textureLoad(got, q + shift.xy, 0);
        let aa = round(a.w * 255.);
        if ((j.flags & 2u) != 0u) { let d = aa - round(b.w * 255.); al += d * d; }
        if ((j.flags & 1u) == 0u || aa >= ${DRAWN}.) {
          n++;
          if (any(a.xyz != b.xyz)) {
            let d = round(srgb(a.xyz) * 255.) - round(srgb(b.xyz) * 255.);
            e += d * d;
            if ((j.flags & 4u) != 0u) { let f = glow(a.xyz, j) - glow(b.xyz, j); g += f * f; }
          }
        }
      }
    }
    add(0u, e.x); add(1u, e.y); add(2u, e.z); add(3u, al); add(4u, g.x); add(5u, g.y); add(6u, g.z);
    atomicAdd(&tally[7], n);
  }
  workgroupBarrier();
  if (live && li < 8u) {
    let s = atomicLoad(&tally[li]);
    // In units of 16, so that a whole large sign fits in 32 bits.
    var u = (s + 8u) >> 4u;
    if (li == 7u) { u = s; }
    if (u > 0u) { atomicAdd(&sums[j.slot * ${SUMS}u + li], u); }
  }
}`;

const READ =   `
@group(0) @binding(0) var raw: texture_2d<f32>;
@group(0) @binding(1) var got: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> px: array<u32>;
@group(0) @binding(3) var<uniform> r: vec4i;
@group(0) @binding(4) var<uniform> shift: vec4i;
fn pack(c: vec4f) -> u32 { return pack4x8unorm(vec4f(select(1.055 * pow(max(c.xyz, vec3f(0.)), vec3f(1. / 2.4)) - 0.055, c.xyz * 12.92, c.xyz <= vec3f(0.0031308)), c.w)); }
@compute @workgroup_size(8, 8)
fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = vec2i(id.xy);
  if (p.x >= r.z || p.y >= r.w) { return; }
  let i = p.y * r.z + p.x;
  px[i] = pack(textureLoad(raw, p + r.xy, 0));
  px[i + r.z * r.w] = pack(textureLoad(got, p + r.xy + shift.xy, 0));
}`;

const UNPACK =   `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var<uniform> shift: vec4i;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4. - 1., f32(i >> 1u) * 4. - 1., 0., 1.); }
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(src, vec2i(p.xy) + shift.xy, 0); }`;

const LAYER = '  layer: u32,\n', ORIGIN = 'let o = vec2u(id.x, id.y + job.first) * 4u;';
export function placed(code: string) {
  if (!code.includes(LAYER) || !code.includes(ORIGIN)) throw new Error('encoder changed');
  return code.replace(LAYER, `${LAYER}  origin: vec2u,\n`).replace(ORIGIN, 'let o = vec2u(id.x, id.y + job.first) * 4u + job.origin;');
}
const ROOM = 8192, CUTS = 64, STRIDE = 256;

const MAP_READ = 1, BUF_SRC = 4, BUF_DST = 8, UNIFORM = 0x40, STORAGE = 0x80;
const LABEL = 'signage.compress';
const BAND = 1 << 20;
const PATCH = 32;

export class GpuCoder implements Coder {
  readonly encoder: Encoder;
  private dev: Any; private judging: Any; private reading: Any; private unpacking: Any; private coding: Any; private layouts: Any[];
  private bench: { jobs: Any; out: Any; errs: Any; group: Any } | null = null;
  private words = new Uint32Array((CUTS * STRIDE) / 4);

  private constructor(dev: Any, encoder: Encoder, layouts: Any[], pipes: Any[]) { this.dev = dev; this.encoder = encoder; this.layouts = layouts; [this.judging, this.reading, this.unpacking, this.coding] = pipes; }

  static async open(dev: Any): Promise<GpuCoder> {
    const compute = (code: string) => dev.createComputePipelineAsync({ label: LABEL, layout: 'auto', compute: { module: dev.createShaderModule({ label: LABEL, code }), entryPoint: 'main' } });
    const module = dev.createShaderModule({ label: LABEL, code: UNPACK });
    const COMPUTE = 4;
    const layouts = [
      dev.createBindGroupLayout({ entries: [
        { binding: 0, visibility: COMPUTE, texture: { sampleType: 'float', viewDimension: '2d-array' } },
        { binding: 1, visibility: COMPUTE, buffer: { type: 'storage' } },
        { binding: 2, visibility: COMPUTE, buffer: { type: 'storage' } },
      ] }),
      dev.createBindGroupLayout({ entries: [{ binding: 0, visibility: COMPUTE, buffer: { type: 'uniform', hasDynamicOffset: true } }] }),
    ];
    const [encoder, ...pipes] = await Promise.all([GpuEncoder.open(dev), compute(JUDGE), compute(READ),
      dev.createRenderPipelineAsync({ label: LABEL, layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm-srgb' }] } }),
      dev.createComputePipelineAsync({ label: LABEL, layout: dev.createPipelineLayout({ bindGroupLayouts: layouts }), compute: { module: dev.createShaderModule({ label: LABEL, code: placed(KERNEL_WGSL) }), entryPoint: 'main' } })]);
    return new GpuCoder(dev, encoder, layouts, pipes);
  }

  guarded(f: () => void) {
    const d = this.dev;
    d.pushErrorScope('validation'); d.pushErrorScope('out-of-memory');
    let scopes: Promise<Any[]>;
    try { f(); } finally { scopes = Promise.all([d.popErrorScope(), d.popErrorScope()]); scopes.catch(() => {}); }
    return scopes.then((s) => { const bad = s.find(Boolean); if (bad) throw new Error(bad.message); });
  }

  private buffer(data: ArrayBufferView, usage: number) {
    const b = this.dev.createBuffer({ size: Math.ceil(data.byteLength / 4) * 4, usage: usage | BUF_DST });
    this.dev.queue.writeBuffer(b, 0, data.buffer, data.byteOffset, data.byteLength);
    return b;
  }
  private view(t: Any, l = 0) { return t.createView({ dimension: '2d', baseMipLevel: l, mipLevelCount: 1 }); }
  private group(pipe: Any, list: Any[]) {
    return this.dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: list.map((r, binding) => ({ binding, resource: r })) });
  }

  private async fetch(size: number, record: (enc: Any, back: Any, keep: (b: Any) => Any) => void): Promise<ArrayBuffer> {
    const made: Any[] = [], keep = (b: Any) => (made.push(b), b);
    let back: Any;
    try {
      await this.guarded(() => {
        back = keep(this.dev.createBuffer({ size, usage: MAP_READ | BUF_DST }));
        const enc = this.dev.createCommandEncoder({ label: LABEL });
        record(enc, back, keep);
        this.dev.queue.submit([enc.finish()]);
      });
      await back.mapAsync(MAP_READ);
      return back.getMappedRange().slice(0);
    } finally { for (const b of made) b.destroy(); }
  }

  private draw(enc: Any, blocks: Any, l: number, to: Any, tl: number, shift: Any) {
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: this.view(to, tl), loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(this.unpacking);
    pass.setBindGroup(0, this.group(this.unpacking, [this.view(blocks, l), { buffer: shift }]));
    pass.draw(3); pass.end();
  }
  private scratch(w: number, h: number) { return this.dev.createTexture({ label: LABEL, size: [w, h, 1], format: 'rgba8unorm-srgb', usage: 4 | 16 }); }

  async judge(raw: Any, blocks: Any, signs: Sign[], alpha: boolean, at: [number, number] = [0, 0], level = 0) {
    const list = signs.flatMap((s, i) => (s.glows.length ? s.glows : [null]).map((g) => ({ s, i, g })));
    if (!list.length) return [];
    const jobs = new ArrayBuffer(list.length * 48), U = new Uint32Array(jobs), F = new Float32Array(jobs);
    let x0 = Infinity, y0 = Infinity, x1 = 0, y1 = 0;
    for (const s of signs) { x0 = Math.min(x0, s.x); y0 = Math.min(y0, s.y); x1 = Math.max(x1, s.x + s.w); y1 = Math.max(y1, s.y + s.h); }
    const bw = x1 - x0, bh = Math.min(y1 - y0, Math.max(PATCH, Math.floor(BAND / bw / PATCH) * PATCH));
    const bands: number[][] = Array.from({ length: Math.ceil((y1 - y0) / bh) }, () => []);
    list.forEach(({ s, g }, k) => {
      U.set([s.x, s.y, s.w, s.h], k * 12);
      if (g) { F.set(g.back, k * 12 + 4); F[k * 12 + 8] = g.gain; }
      U.set([(s.cut ? 1 : 0) | (alpha ? 2 : 0) | (g ? 4 : 0), k], k * 12 + 9);
      for (let y = 0; y < s.h; y += PATCH) {
        const top = s.y + y, end = Math.min(top + PATCH, s.y + s.h);
        for (let b = Math.floor((top - y0) / bh); y0 + b * bh < end; b++) {
          const from = Math.max(top, y0 + b * bh), to = Math.min(end, y0 + (b + 1) * bh);
          for (let x = 0; x < s.w; x += PATCH) bands[b].push(x, from - s.y, k, to - from);
        }
      }
    });
    const size = list.length * SUMS * 4, tmp = this.scratch(bw, bh);
    const got = new Uint32Array(await this.fetch(size, (enc, back, keep) => {
      const sums = keep(this.dev.createBuffer({ size, usage: STORAGE | BUF_SRC })), J = keep(this.buffer(new Uint8Array(jobs), STORAGE));
      bands.forEach((tiles, b) => {
        if (!tiles.length) return;
        const n = tiles.length / 4, across = Math.min(n, 32768), top = y0 + b * bh;
        this.draw(enc, blocks, level, tmp, 0, keep(this.buffer(Int32Array.of(x0 + at[0], top + at[1], 0, 0), UNIFORM)));
        const pass = enc.beginComputePass({ label: LABEL });
        pass.setPipeline(this.judging);
        pass.setBindGroup(0, this.group(this.judging, [this.view(raw, level), this.view(tmp), { buffer: J }, { buffer: keep(this.buffer(Uint32Array.from(tiles), STORAGE)) },
          { buffer: sums }, { buffer: keep(this.buffer(Int32Array.of(-x0, -top, 0, 0), UNIFORM)) }]));
        pass.dispatchWorkgroups(across, Math.ceil(n / across));
        pass.end();
      });
      enc.copyBufferToBuffer(sums, 0, back, 0, size);
    }).finally(() => tmp.destroy()));
    const out = signs.map(() => 99);
    list.forEach(({ s, i }, k) => {
      const e = Float64Array.from(got.subarray(k * SUMS, k * SUMS + SUMS), (v, c) => (c < 7 ? v * 16 : v));
      out[i] = Math.min(out[i], fidelityOf(e, s.w * s.h));
    });
    return out;
  }

  async read(raw: Any, blocks: Any, x: number, y: number, w: number, h: number, at: [number, number] = [0, 0], level = 0) {
    const px = w * h * 4, row = (w / 4) * 16, pitch = Math.ceil(row / 256) * 256;
    const tmp = this.scratch(w, h);
    const all = new Uint8Array(await this.fetch(px * 2 + pitch * (h / 4), (enc, back, keep) => {
      this.draw(enc, blocks, level, tmp, 0, keep(this.buffer(Int32Array.of(x + at[0], y + at[1], 0, 0), UNIFORM)));
      const out = keep(this.dev.createBuffer({ size: px * 2, usage: STORAGE | BUF_SRC }));
      const pass = enc.beginComputePass({ label: LABEL });
      pass.setPipeline(this.reading);
      pass.setBindGroup(0, this.group(this.reading, [this.view(raw, level), this.view(tmp), { buffer: out },
        { buffer: keep(this.buffer(Int32Array.of(x, y, w, h), UNIFORM)) }, { buffer: keep(this.buffer(Int32Array.of(-x, -y, 0, 0), UNIFORM)) }]));
      pass.dispatchWorkgroups(Math.ceil(w / 8), Math.ceil(h / 8));
      pass.end();
      enc.copyBufferToBuffer(out, 0, back, 0, px * 2);
      enc.copyTextureToBuffer({ texture: blocks, mipLevel: level, origin: [x + at[0], y + at[1], 0] }, { buffer: back, offset: px * 2, bytesPerRow: pitch }, [w, h, 1]);
    }).finally(() => tmp.destroy()));
    const code = new Uint8Array(row * (h / 4));
    for (let r = 0; r < h / 4; r++) code.set(all.subarray(px * 2 + r * pitch, px * 2 + r * pitch + row), r * row);
    return { src: all.slice(0, px), got: all.slice(px, px * 2), blocks: code };
  }

  write(blocks: Any, x: number, y: number, w: number, h: number, data: Uint8Array, level = 0) {
    this.dev.queue.writeTexture({ texture: blocks, mipLevel: level, origin: [x, y, 0] }, data, { bytesPerRow: w * 4, rowsPerImage: h / 4 }, [w, h, 1]);
  }

  now(cuts: Cut[]) {
    const d = this.dev;
    if (!this.bench) {
      const jobs = d.createBuffer({ size: CUTS * STRIDE, usage: UNIFORM | BUF_DST });
      this.bench = { jobs, out: d.createBuffer({ size: ROOM * 16, usage: STORAGE | BUF_SRC }), errs: d.createBuffer({ size: 16, usage: STORAGE }),
        group: d.createBindGroup({ layout: this.layouts[1], entries: [{ binding: 0, resource: { buffer: jobs, size: 48 } }] }) };
    }
    const { jobs, out, errs, group } = this.bench, groups = new Map<Any, Map<number, Any>>();
    const groupOf = (t: Any, l: number) => {
      let m = groups.get(t);
      if (!m) groups.set(t, (m = new Map()));
      let g = m.get(l);
      if (!g) m.set(l, (g = d.createBindGroup({ layout: this.layouts[0], entries: [
        { binding: 0, resource: t.createView({ dimension: '2d-array', baseMipLevel: l, mipLevelCount: 1 }) },
        { binding: 1, resource: { buffer: out } }, { binding: 2, resource: { buffer: errs } }] })));
      return g;
    };
    let steps: { c: Cut; row: number; rows: number; across: number; pitch: number; at: number }[] = [], at = 0;
    const flush = () => {
      if (!steps.length) return;
      d.queue.writeBuffer(jobs, 0, this.words, 0, (steps.length * STRIDE) / 4);
      const enc = d.createCommandEncoder({ label: LABEL }), pass = enc.beginComputePass({ label: LABEL });
      pass.setPipeline(this.coding);
      steps.forEach((s, i) => { pass.setBindGroup(0, groupOf(s.c.from, s.c.level)); pass.setBindGroup(1, group, [i * STRIDE]); pass.dispatchWorkgroups(Math.ceil(s.across / 8), Math.ceil(s.rows / 8)); });
      pass.end();
      for (const { c, row, rows, across, pitch, at: o } of steps) enc.copyBufferToTexture({ buffer: out, offset: o * 16, bytesPerRow: pitch * 16, rowsPerImage: rows },
        { texture: c.to, mipLevel: c.toLevel, origin: [c.tx, c.ty + row * 4, 0] }, [across * 4, rows * 4, 1]);
      d.queue.submit([enc.finish()]);
      steps = []; at = 0;
    };
    for (const c of cuts) {
      const across = Math.ceil(c.w / 4), down = Math.ceil(c.h / 4), pitch = Math.ceil(across / 16) * 16;
      for (let row = 0; row < down;) {
        if (at + pitch > ROOM || steps.length === CUTS) flush();
        const rows = Math.min(down - row, Math.floor((ROOM - at) / pitch));
        this.words.set([c.x + c.w, c.y + c.h, across, rows, row, pitch, at, UNJUDGED, 1, 0, c.x, c.y], (steps.length * STRIDE) / 4);
        steps.push({ c, row, rows, across, pitch, at });
        at += rows * pitch; row += rows;
      }
    }
    flush();
  }

  unpack(blocks: Any, raw: Any, levels: number, first = 0) {
    const enc = this.dev.createCommandEncoder({ label: LABEL }), none = this.dev.createBuffer({ size: 16, usage: UNIFORM });
    for (let l = 0; l < levels; l++) this.draw(enc, blocks, l, raw, first + l, none);
    this.dev.queue.submit([enc.finish()]);
    none.destroy();
  }
}
