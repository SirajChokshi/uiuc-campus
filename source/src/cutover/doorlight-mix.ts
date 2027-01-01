import type { Any } from './api.ts';
import { share } from './doorlight-hooks.ts';
import type { Mask } from './doorlight-meter.ts';
import { COVER, MIX, UNCOVER } from './doorlight-wgsl.ts';
import { bind, draw, into, pass, type Pass } from './inlight-gpu.ts';



export interface Weights { street: number; inside: number; shared: number }

export function weightsOf(s: { fade?: number; insideFade?: number; sharedFade?: number }, out: Weights = { street: 1, inside: 1, shared: 1 }): Weights | null {
  if (s.insideFade === undefined && s.sharedFade === undefined) return null;
  out.street = share(s.fade, 1);
  out.inside = share(s.insideFade, out.street);
  out.shared = share(s.sharedFade, out.street);
  return out;
}
export const whole = (w: Weights) => w.street >= 1 && w.inside >= 1 && w.shared >= 1;
export const even = (w: Weights) => w.street === w.inside && w.street === w.shared;

export class Mixer {
  readonly stats = { mixed: 0, covered: 0 };
  private dev: GPUDevice;
  private format: GPUTextureFormat;
  private P: { mix: Pass; cover: Pass; uncover: Pass } | null = null;
  private N: { key: Any[]; g: GPUBindGroup; desc: GPURenderPassDescriptor } | null = null;
  private job: Promise<boolean> | null = null;
  private U = new Float32Array(8);
  private buf!: GPUBuffer;
  private smp!: GPUSampler;
  private none!: GPUTextureView;
  private T: { tex: GPUTexture; view: GPUTextureView } | null = null;
  private C: Any = null;
  private G: { key: Any[]; g: GPUBindGroup } = { key: [], g: null as Any };

  constructor(dev: GPUDevice, format: GPUTextureFormat) { this.dev = dev; this.format = format; }

  get ready() { return !!this.P; }

  prepare(): Promise<boolean> {
    return (this.job ??= (async () => {
      const d = this.dev, module = d.createShaderModule({ label: 'doorlight.mix', code: MIX });
      const [pipe, cover, uncover] = await Promise.all([
        d.createRenderPipelineAsync({
          label: 'doorlight.mix', layout: 'auto', vertex: { module, entryPoint: 'vs' },
          fragment: { module, entryPoint: 'fs', targets: [{ format: this.format, blend: { color: { srcFactor: 'src-alpha', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] },
        }),
        pass(d, 'doorlight.cover', COVER, ['rg8unorm']),
        pass(d, 'doorlight.uncover', UNCOVER, ['rg8unorm']),
      ]);
      this.buf = d.createBuffer({ label: 'doorlight.mix', size: 32, usage: 0x48 });
      this.smp = d.createSampler({ magFilter: 'linear', minFilter: 'linear' });
      this.none = d.createTexture({ label: 'doorlight.none', size: [1, 1], format: 'rg8unorm', usage: 0x04 }).createView();
      const enc = d.createCommandEncoder({ label: 'doorlight.warm' });
      const tmp = ([[pipe, this.format], [cover.pipe, 'rg8unorm'], [uncover.pipe, 'rg8unorm']] as [GPURenderPipeline, GPUTextureFormat][]).map(([p, format]) => {
        const t = d.createTexture({ size: [1, 1], format, usage: 0x10 });
        const e = enc.beginRenderPass({ colorAttachments: [{ view: t.createView(), loadOp: 'clear', storeOp: 'discard' }] });
        e.setPipeline(p); e.end();
        return t;
      });
      d.queue.submit([enc.finish()]);
      try { await d.queue.onSubmittedWorkDone(); } finally { for (const t of tmp) t.destroy(); }
      this.P = { mix: { pipe, layout: pipe.getBindGroupLayout(0) }, cover, uncover };
      return true;
    })().catch((e) => { console.warn('[doorlight] mixing is off', e); return false; }));
  }

  target(w: number, h: number): GPUTextureView | null {
    if (!this.P) return null;
    if (!this.T || this.T.tex.width !== w || this.T.tex.height !== h) {
      this.T?.tex.destroy();
      const tex = this.dev.createTexture({ label: 'doorlight.street', size: [w, h], format: this.format, usage: 0x14 });
      this.T = { tex, view: tex.createView() };
    }
    return this.T.view;
  }

  keep(z: GPUTexture) {
    if (!this.P || !z || !(z.usage & 1)) return false;
    if (this.C?.z !== z) {
      this.drop();
      const d = this.dev, size = [z.width, z.height];
      const laid = d.createTexture({ label: 'doorlight.laid', size, format: z.format, usage: 0x06 });
      const tex = d.createTexture({ label: 'doorlight.cover', size, format: 'rg8unorm', usage: 0x15 }), view = tex.createView();
      this.C = { z, laid, tex, g: bind(d, this.P.cover, [z.createView(), laid.createView()]), desc: { label: 'doorlight.cover', colorAttachments: [into(view)] }, mask: { view, width: z.width, height: z.height, texture: tex } };
    }
    this.send((e) => e.copyTextureToTexture({ texture: z }, { texture: this.C.laid }, [z.width, z.height]));
    return true;
  }
  relay(enc: GPUCommandEncoder) {
    const C = this.C;
    if (C) enc.copyTextureToTexture({ texture: C.z }, { texture: C.laid }, [C.z.width, C.z.height]);
  }
  cover(): Mask | null {
    if (!this.P || !this.C) return null;
    this.send((e) => draw(e, this.P!.cover, this.C.g, this.C.desc));
    this.stats.covered++;
    return this.C.mask;
  }

  uncover(enc: GPUCommandEncoder, z: GPUTexture, before: GPUTexture, mask: GPUTextureView) {
    if (!this.P) return;
    let N = this.N;
    if (!N || N.key[0] !== z || N.key[1] !== before || N.key[2] !== mask) {
      N = this.N = { key: [z, before, mask], g: bind(this.dev, this.P.uncover, [z.createView(), before.createView()]), desc: { label: 'doorlight.uncover', colorAttachments: [{ view: mask, loadOp: 'load', storeOp: 'store' }] } };
    }
    draw(enc, this.P.uncover, N.g, N.desc);
  }

  mix(canvas: GPUTextureView, w: Weights, mask: Mask | null, shared: boolean, fill: number) {
    if (!this.P || !this.T) return;
    const U = this.U, m = mask?.view ?? this.none;
    U[0] = w.street; U[1] = w.inside; U[2] = w.shared; U[3] = 1 / this.T.tex.width;
    U[4] = 1 / this.T.tex.height; U[5] = mask ? 1 : 0; U[6] = mask && shared ? 1 : 0; U[7] = fill;
    this.dev.queue.writeBuffer(this.buf, 0, U);
    if (this.G.key[0] !== this.T.view || this.G.key[1] !== m) this.G = { key: [this.T.view, m], g: bind(this.dev, this.P.mix, [this.buf, this.T.view, m, this.smp]) };
    this.send((e) => draw(e, this.P!.mix, this.G.g, { label: 'doorlight.mix', colorAttachments: [{ view: canvas, loadOp: 'load', storeOp: 'store' }] }));
    this.stats.mixed++;
  }

  private send(f: (e: GPUCommandEncoder) => void) { const e = this.dev.createCommandEncoder({ label: 'doorlight' }); f(e); this.dev.queue.submit([e.finish()]); }
  private drop() { this.C?.laid.destroy(); this.C?.tex.destroy(); this.C = null; this.G = { key: [], g: null as Any }; }
  free() { this.T?.tex.destroy(); this.T = null; this.N = null; this.drop(); }
}
