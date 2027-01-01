import type { Any } from './api.ts';
import { bind, draw, into, pass, type Pass } from './inlight-gpu.ts';



const code = (g: boolean) =>   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@group(0) @binding(0) var c: texture_2d<f32>;
@group(0) @binding(1) var z: texture_depth_2d;
${g ? '@group(0) @binding(2) var g: texture_2d<f32>;' : ''}
struct O { @location(0) c: vec4f, ${g ? '@location(1) g: vec4f,' : ''} @builtin(frag_depth) d: f32 };
@fragment fn fs(@builtin(position) p: vec4f) -> O {
  let q = vec2i(p.xy);
  return O(textureLoad(c, q, 0), ${g ? 'textureLoad(g, q, 0),' : ''} textureLoad(z, q, 0));
}`;

interface Kept { w: number; h: number; tex: GPUTexture[]; views: GPUTextureView[]; desc: GPURenderPassDescriptor; of: Any[]; group: GPUBindGroup | null }

export class Aside {
  private dev: GPUDevice;
  private g: GPUTextureFormat | null;
  private P: Pass | null = null;
  private K: Kept | null = null;

  constructor(dev: GPUDevice, g: GPUTextureFormat | null) {
    this.dev = dev; this.g = g;
    pass(dev, 'doorexpo.aside', code(!!g), g ? ['rgba16float', g] : ['rgba16float'], 'depth32float').then((p) => { this.P = p; }, (e) => console.warn('[doorexpo] no crossfade', e));
  }

  get ready() { return !!this.P; }

  take(h: Any) {
    const w = h.width, ht = h.height, g = this.g ? h.gbuf?.[0] ?? null : null;
    if (!this.P || (this.g && !g)) return false;
    let K = this.K;
    if (!K || K.w !== w || K.h !== ht) {
      this.free();
      const make = (format: GPUTextureFormat) => this.dev.createTexture({ label: 'doorexpo.aside', size: [w, ht], format, usage: 0x14 });
      const tex = [make('rgba16float'), make('depth32float'), ...(this.g ? [make(this.g)] : [])], views = tex.map((t) => t.createView());
      K = this.K = { w, h: ht, tex, views, of: [], group: null, desc: { label: 'doorexpo.aside', colorAttachments: [into(views[0]), ...(this.g ? [into(views[2])] : [])], depthStencilAttachment: { view: views[1], depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } } };
    }
    const of = [h.color, h.depth, g];
    if (!K.group || of.some((v, i) => v !== K!.of[i])) { K.of = of; K.group = bind(this.dev, this.P, of); }
    draw(h.enc, this.P, K.group, K.desc);
    return true;
  }

  give(hook: Any) {
    const K = this.K;
    if (!K || !hook || hook.width !== K.w || hook.height !== K.h) return;
    hook.color = K.views[0]; hook.depth = K.views[1];
    if (this.g && hook.g0) hook.g0 = K.views[2];
  }

  free() { for (const t of this.K?.tex ?? []) t.destroy(); this.K = null; }
}
