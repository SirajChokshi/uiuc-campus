import type { Any } from './api.ts';


const CODE =   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@group(0) @binding(0) var src: texture_2d<f32>;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return vec4f(textureLoad(src, vec2i(p.xy), 0).rgb, 1.0); }
`;

export class Mixer {
  private dev: GPUDevice;
  private format: GPUTextureFormat;
  private pipe: GPURenderPipeline | null = null;
  private T: { tex: GPUTexture; view: GPUTextureView; g: GPUBindGroup; desc: GPURenderPassDescriptor } | null = null;
  private k = [0, 0, 0, 0];

  constructor(dev: GPUDevice, format: GPUTextureFormat) {
    this.dev = dev; this.format = format;
    const module = dev.createShaderModule({ label: 'doorexpo.mix', code: CODE });
    dev.createRenderPipelineAsync({
      label: 'doorexpo.mix', layout: 'auto', vertex: { module, entryPoint: 'vs' },
      fragment: { module, entryPoint: 'fs', targets: [{ format, blend: { color: { srcFactor: 'constant', dstFactor: 'one-minus-constant', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] },
    }).then((p) => { this.pipe = p; }, (e) => console.warn('[doorexpo] no crossfade', e));
  }

  get ready() { return !!this.pipe; }
  get texture() { return this.T?.tex; }

  target(w: number, h: number): GPUTextureView {
    if (!this.T || this.T.tex.width !== w || this.T.tex.height !== h) {
      this.free();
      const tex = this.dev.createTexture({ label: 'doorexpo.mix', size: [w, h], format: this.format, usage: 0x15 }), view = tex.createView();
      const g = this.dev.createBindGroup({ layout: this.pipe!.getBindGroupLayout(0), entries: [{ binding: 0, resource: view }] });
      this.T = { tex, view, g, desc: { label: 'doorexpo.mix', colorAttachments: [{ view, loadOp: 'load', storeOp: 'store' }] } };
    }
    return this.T.view;
  }

  mix(onto: GPUTextureView, share: number) {
    const T = this.T;
    if (!T || !this.pipe || share <= 0) return;
    (T.desc.colorAttachments as Any)[0].view = onto;
    this.k.fill(Math.min(1, share));
    const enc = this.dev.createCommandEncoder({ label: 'doorexpo.mix' }), e = enc.beginRenderPass(T.desc);
    e.setPipeline(this.pipe); e.setBindGroup(0, T.g); e.setBlendConstant(this.k); e.draw(3); e.end();
    this.dev.queue.submit([enc.finish()]);
  }

  free() { this.T?.tex.destroy(); this.T = null; }
}
