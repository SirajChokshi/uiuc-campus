


type Any = any;

interface Pass {
  passDescriptor: { colorAttachments: { view: Any; loadOp: 'clear'; storeOp: 'store' }[] };
  layer: number;
  pipeline: Any;
  group: Any;
  readonly renderBundles: Any[];
}

const done = new WeakSet<object>();

function stock(o: Any, name: string, ...uses: string[]) {
  const f = o?.[name];
  if (typeof f !== 'function' || Object.hasOwn(o, name)) return false;
  const src = Function.prototype.toString.call(f);
  return uses.every((u) => src.includes(u));
}

class Step implements Pass {
  passDescriptor: Pass['passDescriptor'];
  layer: number;
  pipeline: Any;
  group: Any;
  private device: Any;
  private format: string;
  private bundles: Any[] | null = null;
  constructor(device: Any, format: string, view: Any, layer: number, pipeline: Any, group: Any) {
    this.device = device; this.format = format; this.layer = layer; this.pipeline = pipeline; this.group = group;
    this.passDescriptor = { colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store' }] };
  }
  get renderBundles() {
    if (!this.bundles) {
      const e = this.device.createRenderBundleEncoder({ colorFormats: [this.format] });
      e.setPipeline(this.pipeline); e.setBindGroup(0, this.group); e.draw(3, 1, 0, this.layer);
      this.bundles = [e.finish()];
    }
    return this.bundles;
  }
}

function adopt(p: Any) {
  if (!p || done.has(p)) return;
  done.add(p);
  if (!p.device || !p.mipmapSampler || !p.noFlipUniformBuffer || typeof p.getTransferPipeline !== 'function'
    || !stock(p, 'generateMipmaps', '_mipmapCreateBundles', '_mipmapRunBundles')
    || !stock(p, '_mipmapCreateBundles', 'getTransferPipeline', 'textureBindingViewDimension', 'mipmapSampler', 'noFlipUniformBuffer', 'createRenderBundleEncoder', 'renderBundles', 'passDescriptor')
    || !stock(p, '_mipmapRunBundles', 'passDescriptor', 'executeBundles', 'renderBundles')) return;
  const device = p.device, run = p._mipmapRunBundles;
  const R = (globalThis as Any).GPURenderPassEncoder?.prototype, draw = R?.draw;

  p._mipmapCreateBundles = function (t: Any): Pass[] {
    const dim = t.textureBindingViewDimension || '2d-array', format = t.format;
    const pipeline = this.getTransferPipeline(format, dim), layout = pipeline.getBindGroupLayout(0), passes: Pass[] = [];
    for (let level = 1; level < t.mipLevelCount; level++) {
      const group = device.createBindGroup({ layout, entries: [
        { binding: 0, resource: this.mipmapSampler },
        { binding: 1, resource: t.createView({ dimension: dim, baseMipLevel: level - 1, mipLevelCount: 1 }) },
        { binding: 2, resource: { buffer: this.noFlipUniformBuffer } },
      ] });
      for (let layer = 0; layer < t.depthOrArrayLayers; layer++) {
        const view = t.createView({ dimension: '2d', baseMipLevel: level, mipLevelCount: 1, baseArrayLayer: layer, arrayLayerCount: 1 });
        passes.push(new Step(device, format, view, layer, pipeline, group));
      }
    }
    return passes;
  };

  p._mipmapRunBundles = function (encoder: Any, passes: Any[], only: Set<number> | null = null) {
    if (R && R.draw !== draw) { run.call(this, encoder, passes, only); return; }
    const all = only === null || only.size === 0;
    for (let i = 0; i < passes.length; i++) {
      const s = passes[i];
      if (!all && !only.has(s.layer)) continue;
      if (!(s instanceof Step)) { run.call(this, encoder, [s]); continue; }
      const e = encoder.beginRenderPass(s.passDescriptor);
      e.setPipeline(s.pipeline);
      e.setBindGroup(0, s.group);
      e.draw(3, 1, 0, s.layer);
      e.end();
    }
  };
}

export function directMipmaps(renderer: unknown) {
  const b = (renderer as Any)?.backend, u = b?.textureUtils;
  if (b?.isWebGPUBackend !== true || !u || done.has(u) || !stock(u, '_getPassUtils', '_passUtils')) return;
  done.add(u);
  const get = u._getPassUtils;
  u._getPassUtils = function () {
    const p = get.call(this);
    adopt(p);
    return p;
  };
  if (b.device) adopt(get.call(u));
}
