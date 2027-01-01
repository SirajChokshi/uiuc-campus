import type { Any } from './api.ts';
import { limbEntry } from './compose-limbs-wgsl.ts';


export interface Pass { pipe: GPURenderPipeline; layout: GPUBindGroupLayout; label: string }

export async function pass(dev: GPUDevice, label: string, code: string, targets: GPUTextureFormat[], depth?: Partial<GPUDepthStencilState>): Promise<Pass> {
  const module = dev.createShaderModule({ label, code });
  const pipe = await dev.createRenderPipelineAsync({
    label, layout: 'auto', vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: targets.map((format) => ({ format })) },
    ...(depth && { depthStencil: { format: 'depth32float', depthWriteEnabled: true, depthCompare: 'always', ...depth } }),
  });
  return { pipe, layout: pipe.getBindGroupLayout(0), label };
}

export const bind = (dev: GPUDevice, p: Pass, list: Any[]) => dev.createBindGroup({
  layout: p.layout,
  entries: list.flatMap((r, binding) => (r ? [{ binding, resource: typeof r.getMappedRange === 'function' || typeof r.mapAsync === 'function' ? { buffer: r } : r }] : [])).concat(limbEntry(dev, p.label)),
});

export const uniform = (dev: GPUDevice, bytes: number) => dev.createBuffer({ size: bytes, usage: 0x48 });

export function draw(enc: GPUCommandEncoder, p: Pass, group: GPUBindGroup, desc: GPURenderPassDescriptor) {
  const e = enc.beginRenderPass(desc);
  e.setPipeline(p.pipe); e.setBindGroup(0, group); e.draw(3); e.end();
}

export const into = (view: GPUTextureView, load = true): GPURenderPassColorAttachment => ({ view, loadOp: load ? 'load' : 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
