import type { Any } from './api.ts';
import { roomBinds, roomDraw, roomPass } from './doorpatio-light.ts';
import { toneBinds, tonePass, withTone } from './inlook-tone.ts';
import { liftBinds, liftPass, withLift } from './nightin-tone.ts';


export interface Pass { pipe: GPURenderPipeline; layout: GPUBindGroupLayout }

export async function pass(dev: GPUDevice, label: string, code: string, targets: GPUTextureFormat[], depth?: GPUTextureFormat): Promise<Pass> {
  return roomPass(dev, withLift(withTone(code)), (code) => build(dev, label, code, targets, depth));
}

async function build(dev: GPUDevice, label: string, code: string, targets: GPUTextureFormat[], depth?: GPUTextureFormat): Promise<Pass> {
  const module = dev.createShaderModule({ label, code });
  const pipe = await dev.createRenderPipelineAsync({
    label, layout: 'auto', vertex: { module, entryPoint: 'vs' },
    fragment: { module, entryPoint: 'fs', targets: targets.map((format) => ({ format })) },
    ...(depth && { depthStencil: { format: depth, depthWriteEnabled: true, depthCompare: 'always' as const } }),
  });
  return liftPass(dev, code, tonePass(dev, code, { pipe, layout: pipe.getBindGroupLayout(0) }));
}

export const bind = (dev: GPUDevice, p: Pass, list: Any[]) => dev.createBindGroup({
  layout: p.layout,
  entries: liftBinds(p, roomBinds(p, toneBinds(p, list))).flatMap((r, binding) => (r ? [{ binding, resource: typeof r.mapAsync === 'function' ? { buffer: r } : r }] : [])),
});

export function draw(enc: GPUCommandEncoder, p: Pass, group: GPUBindGroup, desc: GPURenderPassDescriptor) {
  roomDraw(p);
  const e = enc.beginRenderPass(desc);
  e.setPipeline(p.pipe); e.setBindGroup(0, group); e.draw(3); e.end();
}

export const into = (view: GPUTextureView): GPURenderPassColorAttachment => ({ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] });
