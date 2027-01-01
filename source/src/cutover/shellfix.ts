


import { Matrix4 } from 'three/webgpu';
import type { Any } from './api.ts';
import { bind, draw, pass, type Pass } from './inlight-gpu.ts';
import type { Shield } from './walkin-exit-cutview-shield.ts';

export const BACK = { least: 0.05, share: 0.01, slope: 1.5, most: 0.6 };

export const BACK_WGSL =   `
struct U { toWorld: mat4x4f, k: vec4f, at: vec4f, n: vec4f };   // k: depth terms, 1/w, 1/h; at: x0, z0, 1/cell; n: w, h
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var<storage, read> cells: array<vec4f>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
fn far(d: f32) -> f32 { return u.k.y / (min(d, 0.9999999) + u.k.x); }
fn beside(q: vec2i) -> f32 { return far(textureLoad(z, clamp(q, vec2i(0), vec2i(textureDimensions(z)) - 1), 0)); }
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 {
  let q = vec2i(p.xy);
  let d = textureLoad(z, q, 0);
  if (d >= 1.0) { return d; }
  let h = u.toWorld * vec4f(p.xy * u.k.zw * vec2f(2.0, -2.0) + vec2f(-1.0, 1.0), d, 1.0);
  let w = h.xyz / h.w;
  let c = floor((w.xz - u.at.xy) * u.at.z);
  if (any(c < vec2f(0.0)) || any(c >= u.n.xy)) { return d; }
  let v = cells[u32(c.y) * u32(u.n.x) + u32(c.x)];
  if (w.y < v.x || w.y > v.y || (w.y >= v.z && w.y <= v.w)) { return d; }
  let m = far(d);
  // The gentler side of each axis, so that outlines don't count as slope.
  let sx = min(abs(beside(q + vec2i(1, 0)) - m), abs(beside(q - vec2i(1, 0)) - m));
  let sy = min(abs(beside(q + vec2i(0, 1)) - m), abs(beside(q - vec2i(0, 1)) - m));
  let back = min(${BACK.least} + ${BACK.share} * m + ${BACK.slope} * (sx + sy), ${BACK.most});
  return clamp(u.k.y / (m + back) - u.k.x, d, 0.9999999);
}`;

const FORMAT: GPUTextureFormat = 'depth32float';

export class Setback {
  on = true;
  readonly stats = { frames: 0, ready: false, error: '' };
  private dev: GPUDevice;
  private P: Pass | null = null;
  private job: Promise<void> | null = null;
  private buf: GPUBuffer | null = null;
  private cells: GPUBuffer | null = null;
  private of: Shield | null = null;
  private U = new Float32Array(28);
  private a = new Matrix4(); private b = new Matrix4();
  private K: { w: number; h: number; tex: GPUTexture; view: GPUTextureView; desc: GPURenderPassDescriptor } | null = null;
  private groups = new Map<GPUTextureView, GPUBindGroup>();
  from: GPUTextureView | null = null;
  to: GPUTextureView | null = null;

  constructor(dev: GPUDevice) { this.dev = dev; }

  prepare() {
    return (this.job ??= pass(this.dev, 'shellfix', BACK_WGSL, [], FORMAT).then((p) => {
      this.buf = this.dev.createBuffer({ label: 'shellfix', size: 112, usage: 0x48 });
      this.P = p; this.stats.ready = true;
    }, (e) => { this.stats.error = String(e?.message ?? e); console.warn('[shellfix] off', e); }));
  }

  run(h: Any, S: Shield | null): GPUTextureView | null {
    this.from = this.to = null;
    if (!this.on || !S || !h?.depth || !h.enc || !h.proj || !h.view) return null;
    if (!this.P) { void this.prepare(); return null; }
    const d = this.dev, w = h.width, ht = h.height, src: GPUTextureView = h.depth;
    if (!this.K || this.K.w !== w || this.K.h !== ht) {
      this.free();
      const tex = d.createTexture({ label: 'shellfix', size: [w, ht], format: FORMAT, usage: 0x14 }), view = tex.createView();
      this.K = { w, h: ht, tex, view, desc: { label: 'shellfix', colorAttachments: [], depthStencilAttachment: { view, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } } };
    }
    if (S !== this.of) {
      if (!this.cells || this.cells.size < S.data.byteLength) { this.cells?.destroy(); this.cells = d.createBuffer({ label: 'shellfix.cells', size: S.data.byteLength, usage: 0x88 }); }
      d.queue.writeBuffer(this.cells, 0, S.data as Float32Array<ArrayBuffer>);
      this.of = S; this.groups.clear();
    }
    const U = this.U, J = h.proj;
    this.a.fromArray(J).multiply(this.b.fromArray(h.view)).invert().toArray(U, 0);
    U[16] = J[10]; U[17] = J[14]; U[18] = 1 / w; U[19] = 1 / ht;
    U[20] = S.x0; U[21] = S.z0; U[22] = 1 / S.cell; U[24] = S.w; U[25] = S.h;
    d.queue.writeBuffer(this.buf!, 0, U);
    let g = this.groups.get(src);
    if (!g) { if (this.groups.size > 4) this.groups.clear(); this.groups.set(src, (g = bind(d, this.P, [this.buf, src, this.cells]))); }
    draw(h.enc, this.P, g, this.K.desc);
    this.stats.frames++;
    this.from = src; this.to = this.K.view;
    return this.to;
  }

  again(src: GPUTextureView): GPUTextureView | null {
    if (!this.P || !this.K || !this.cells) return null;
    let g = this.groups.get(src);
    if (!g) this.groups.set(src, (g = bind(this.dev, this.P, [this.buf, src, this.cells])));
    const enc = this.dev.createCommandEncoder();
    draw(enc, this.P, g, this.K.desc);
    this.dev.queue.submit([enc.finish()]);
    return this.K.view;
  }

  join(I: Any, shield: () => Shield | null) {
    const late = I.late, self = this;
    I.late = function (h: Any) {
      let to: GPUTextureView | null = null;
      try { to = self.run(h, shield()); } catch (e) { self.on = false; self.stats.error = String((e as Error)?.message ?? e); console.warn('[shellfix] off', e); }
      if (!to) return late.call(I, h);
      const was = Object.getOwnPropertyDescriptor(h, 'depth');
      try {
        if (was && !was.configurable) return late.call(I, Object.create(h, { depth: { value: to } }));
        Object.defineProperty(h, 'depth', { value: to, configurable: true, writable: true, enumerable: true });
        try { return late.call(I, h); } finally { if (was) Object.defineProperty(h, 'depth', was); else delete h.depth; }
      } finally { self.from = self.to = null; }
    };
  }

  free() { this.K?.tex.destroy(); this.K = null; this.groups.clear(); this.from = this.to = null; }
}
