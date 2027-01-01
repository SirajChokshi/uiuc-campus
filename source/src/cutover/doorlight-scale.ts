import type { Any } from './api.ts';
import type { Mask } from './doorlight-meter.ts';
import { scale } from './doorlight-wgsl.ts';
import { bind, draw, type Pass } from './inlight-gpu.ts';


const MOST = 8;
const HALF: GPUTextureFormat = 'rgba16float';

async function make(dev: GPUDevice, up: boolean): Promise<Pass> {
  const label = up ? 'doorlight.lift' : 'doorlight.dim', module = dev.createShaderModule({ label, code: scale(up) });
  const color: GPUBlendComponent = up ? { srcFactor: 'dst', dstFactor: 'one', operation: 'add' } : { srcFactor: 'zero', dstFactor: 'src', operation: 'add' };
  const pipe = await dev.createRenderPipelineAsync({
    label, layout: 'auto', vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: [{ format: HALF, writeMask: 7, blend: { color, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } } }] },
  });
  return { pipe, layout: pipe.getBindGroupLayout(0) };
}

export interface ScalePasses { up: Pass; down: Pass }
export const scalePasses = (dev: GPUDevice): Promise<ScalePasses> => Promise.all([make(dev, true), make(dev, false)]).then(([up, down]) => ({ up, down }));

export function sourceOf(r: Any, fine: Any): Any {
  const quad = fine?._quadMesh;
  if (!quad) return null;
  for (const ro of r._objects?._renderObjects ?? []) {
    if (ro.object !== quad || !ro._bindings) continue;
    for (const bg of ro._bindings) for (const b of bg.bindings) {
      const t = b.isSampledTexture ? b._texture?.renderTarget : null;
      if (t && t.textures?.length === 1 && t.width > fine.renderTarget.width) return t;
    }
  }
  return null;
}

export class InsideScale {
  frames = 0;
  private dev: GPUDevice;
  private P: ScalePasses;
  private buf: GPUBuffer;
  private smp: GPUSampler;
  private none: GPUTextureView;
  private U = new Float32Array(4);
  private G: Any = null;

  constructor(dev: GPUDevice, p: ScalePasses) {
    this.dev = dev; this.P = p;
    this.buf = dev.createBuffer({ label: 'doorlight.scale', size: 16, usage: 0x48 });
    this.smp = dev.createSampler({ magFilter: 'linear', minFilter: 'linear' });
    this.none = dev.createTexture({ label: 'doorlight.none', size: [1, 1], format: 'rg8unorm', usage: 0x04 }).createView();
  }

  apply(tex: GPUTexture | undefined, stops: number, mask: Mask | null, fill: number) {
    if (!tex || tex.format !== HALF || !stops || (!mask?.view && fill <= 0)) return;
    const up = stops > 0, p = up ? this.P.up : this.P.down, m = mask?.view ?? this.none, U = this.U;
    U[0] = Math.max(-MOST, Math.min(MOST, stops)); U[1] = 1 / tex.width; U[2] = 1 / tex.height; U[3] = mask?.view ? -1 : fill;
    this.dev.queue.writeBuffer(this.buf, 0, U);
    if (this.G?.tex !== tex || this.G.m !== m || this.G.p !== p) {
      this.G = { tex, m, p, g: bind(this.dev, p, [this.buf, m, this.smp]), desc: { label: 'doorlight.scale', colorAttachments: [{ view: tex.createView(), loadOp: 'load', storeOp: 'store' }] } };
    }
    const e = this.dev.createCommandEncoder({ label: 'doorlight.scale' });
    draw(e, p, this.G.g, this.G.desc);
    this.dev.queue.submit([e.finish()]);
    this.frames++;
  }
  free() { this.G = null; }
}
