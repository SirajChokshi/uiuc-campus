// Small WebGPU helpers shared by the lighting and post passes.

export const U = { COPY_DST: 2, TEX: 4, STORE: 8, RT: 16, UNIFORM: 0x40, BUF_DST: 8 };
export const BPP = { rgba16float: 8, rg16float: 4, r16float: 2, r32float: 4, rgba32float: 16, rgba8unorm: 4, 'rgba8unorm-srgb': 4, bgra8unorm: 4, rg8unorm: 2, r8unorm: 1, depth32float: 4, rg11b10ufloat: 4, r32uint: 4 };

const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);
export function toHalf(v) {
  f32[0] = v;
  const x = u32[0], s = (x >>> 16) & 0x8000, e = ((x >>> 23) & 255) - 112;
  let m = x & 0x7fffff;
  if (e <= 0) { if (e < -10) return s; m |= 0x800000; return s | ((m >> (14 - e)) + ((m >> (13 - e)) & 1)); }
  if (e >= 31) return s | 0x7bff;
  return s + ((e << 10) + (m >> 13) + ((m >> 12) & 1));
}
export function fromHalf(h) {
  const e = (h >> 10) & 31, m = h & 1023, s = h & 0x8000 ? -1 : 1;
  return s * (e ? (1 + m / 1024) * 2 ** (e - 15) : m * 2 ** -24);
}
export function unbase64(s) {
  const b = atob(s), u = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
  return new Uint16Array(u.buffer);
}

/** WGSL float literal. */
export const fl = (x) => { const s = String(+(+x).toPrecision(7)); return /[.e]/.test(s) ? s : s + '.0'; };
export const v3 = (a) => `vec3f(${a.map(fl).join(', ')})`;

export const FULLSCREEN = /* wgsl */`
struct FsIn { @builtin(position) pos: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> FsIn {
  let p = vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0;
  return FsIn(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}`;

/** Tracks bytes of the textures it makes. */
export class Gpu {
  constructor(device) {
    this.d = device; this.bytes = 0; this.owned = []; this.pending = [];
    this.lin = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    this.rep = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
    this.wrapU = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat' });
  }
  tex(label, w, h, format, { layers = 1, mips = 1, usage = U.TEX | U.RT, keep = false } = {}) {
    w = Math.max(1, Math.floor(w)); h = Math.max(1, Math.floor(h));
    const t = this.d.createTexture({ label: 'shade.' + label, size: [w, h, layers], format, mipLevelCount: mips, usage });
    let n = 0; for (let i = 0; i < mips; i++) n += Math.max(1, w >> i) * Math.max(1, h >> i) * layers * (BPP[format] ?? 4);
    const o = { t, w, h, n, format, mips, view: t.createView(layers > 1 ? { dimension: '2d-array' } : {}) };
    o.level = (i) => (o.lv ??= [])[i] ??= t.createView({ baseMipLevel: i, mipLevelCount: 1, dimension: '2d' });
    if (keep) this.bytes += n; else this.owned.push(o);
    return o;
  }
  upload(label, w, h, format, data, layers = 1, mip = 0, into = null, mips = 1) {
    const o = into ?? this.tex(label, w, h, format, { layers, mips, usage: U.TEX | U.COPY_DST, keep: true });
    const W = Math.max(1, o.w >> mip), H = Math.max(1, o.h >> mip);
    this.d.queue.writeTexture({ texture: o.t, mipLevel: mip }, data, { bytesPerRow: W * BPP[o.format], rowsPerImage: H }, [W, H, layers]);
    return o;
  }
  release() { for (const o of this.owned) o.t.destroy(); this.owned = []; }
  get total() { return this.bytes + this.owned.reduce((s, o) => s + o.n, 0); }
  uniform(size) { return this.d.createBuffer({ size, usage: U.UNIFORM | U.BUF_DST }); }

  /** A full-screen pass. `targets` are formats or target states. Compiled in the background; await ready(). */
  pass(label, code, targets, extra = {}) {
    const module = this.d.createShaderModule({ label, code: FULLSCREEN + code });
    const P = { label, pipe: null, layout: null };
    const desc = { label: 'shade.' + label, layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: targets.map((t) => (typeof t === 'string' ? { format: t } : t)) }, ...extra };
    if (extra.vertex) desc.vertex = { module, ...extra.vertex };
    this.pending.push(this.d.createRenderPipelineAsync(desc).then((p) => { P.pipe = p; P.layout = p.getBindGroupLayout(0); }, (e) => { throw new Error(`shade pass ${label}: ${e.message}`); }));
    return P;
  }
  compute(label, code) {
    const module = this.d.createShaderModule({ label, code });
    const P = { label, pipe: null, layout: null };
    this.pending.push(this.d.createComputePipelineAsync({ label: 'shade.' + label, layout: 'auto', compute: { module, entryPoint: 'main' } }).then((p) => { P.pipe = p; P.layout = p.getBindGroupLayout(0); }, (e) => { throw new Error(`shade pass ${label}: ${e.message}`); }));
    return P;
  }
  async ready() {
    const bad = (await Promise.allSettled(this.pending.splice(0))).filter((r) => r.status === 'rejected');
    if (bad.length) throw bad[0].reason;
  }
  /** Bindings in order from 0; null entries are skipped. */
  bind(P, list) {
    const entries = [];
    list.forEach((r, binding) => { if (r) entries.push({ binding, resource: r instanceof GPUBuffer ? { buffer: r } : r.view ?? r }); });
    return this.d.createBindGroup({ layout: P.layout, entries });
  }
  /** A prepared draw of pass P into `out` (one target or several). */
  draw(P, out, list, { load = false, depth = null } = {}) {
    const outs = Array.isArray(out) ? out : [out];
    const desc = { label: 'shade.' + P.label, colorAttachments: outs.map((o) => ({ view: o.view ?? o, loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] })) };
    if (depth) desc.depthStencilAttachment = depth;
    return { pipe: P.pipe, group: this.bind(P, list), desc };
  }
  run(enc, D) {
    const p = enc.beginRenderPass(D.desc);
    p.setPipeline(D.pipe); p.setBindGroup(0, D.group); p.draw(3); p.end();
  }
}

/** Declares bindings in order from a list like ['u:name:Type', 's:lin', 't:src']. */
export function decl(list) {
  return list.map((s, i) => {
    const [k, n] = s.split(':');
    const t = { u: `var<uniform> ${n}: ${k === 'u' ? (s.split(':')[2] ?? 'Post') : ''}`, s: `var ${n}: sampler`, c: `var ${n}: sampler_comparison`, t: `var ${n}: texture_2d<f32>`, d: `var ${n}: texture_depth_2d`, a: `var ${n}: texture_2d_array<f32>`, A: `var ${n}: texture_depth_2d_array`, b: `var ${n}: texture_cube<f32>`, r: `var<storage, read> ${n}: ${s.split(':')[2]}` }[k];
    return `@group(0) @binding(${i}) ${t};\n`;
  }).join('');
}
