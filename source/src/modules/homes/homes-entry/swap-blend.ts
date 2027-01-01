


type Any = any;

const COPY_SRC = 1, COPY_DST = 2, BINDING = 4;
const MIXABLE = new Set(['rgba16float', 'rgba8unorm', 'bgra8unorm', 'rgba8unorm-srgb', 'bgra8unorm-srgb', 'rgb10a2unorm']);

const CODE = `
@group(0) @binding(0) var kept: texture_2d<f32>;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f { return textureLoad(kept, vec2i(p.xy), 0); }
`;

export type Rect = [number, number, number, number];

interface Kept { w: number; h: number; key: string; color: Any; depth: Any; group: Any }

export class Blend {
  private be: Any;
  private pipes = new Map<string, Any>();
  private kept: Kept | null = null;
  broken = false;

  static of(r: Any): Blend | null {
    const be = r?.backend;
    return be?.isWebGPUBackend === true && be.device && typeof be._resetRenderContextData === 'function' && typeof be.get === 'function' ? new Blend(be) : null;
  }
  private constructor(be: Any) { this.be = be; }

  fits(rc: Any) {
    if (this.broken || !rc?.textures?.length || !rc.renderTarget || !rc.depth || !rc.depthTexture || rc.stencil || rc.sampleCount > 1 || rc.activeMipmapLevel > 0 || rc.viewport || rc.scissor || rc.occlusionQueryCount > 0) return false;
    const d = this.be.get(rc), c = this.be.get(rc.textures[0]).texture, z = this.be.get(rc.depthTexture).texture;
    return !!d.currentPass && !!d.encoder && !!d.descriptor && !!c && !!z && c.sampleCount === 1 && z.sampleCount === 1 && c.depthOrArrayLayers === 1 && z.depthOrArrayLayers === 1 &&
      MIXABLE.has(c.format) && (c.usage & COPY_SRC) !== 0 && (z.usage & (COPY_SRC | COPY_DST)) === (COPY_SRC | COPY_DST);
  }

  private key(rc: Any) { return rc.textures.map((t: Any) => this.be.get(t).texture?.format).join() + '|' + this.be.get(rc.depthTexture).texture.format; }

  ready(rc: Any) {
    const key = this.key(rc), p = this.pipes.get(key);
    if (p !== undefined) return p !== null;
    this.pipes.set(key, null);
    const all = rc.textures.map((t: Any) => this.be.get(t).texture), z = this.be.get(rc.depthTexture).texture;
    const dev = this.be.device, module = dev.createShaderModule({ label: 'homes.swap', code: CODE });
    const mix = { srcFactor: 'constant', dstFactor: 'one-minus-constant', operation: 'add' };
    const targets = all.map((t: Any, i: number) => (i ? { format: t.format, writeMask: 0 } : { format: t.format, blend: { color: mix, alpha: mix } }));
    dev.createRenderPipelineAsync({
      label: 'homes.swap', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets },
      depthStencil: { format: z.format, depthWriteEnabled: false, depthCompare: 'always' },
    }).then(async (q: Any) => { await this.prove(all, z, key, q); this.pipes.set(key, q); })
      .catch((e: unknown) => { this.broken = true; console.warn('[homes] detail fades off', e); });
    return false;
  }

  private async prove(colors: Any[], z: Any, key: string, pipe: Any) {
    const dev = this.be.device, c = colors[0], k = this.make(c, z, key, pipe);
    dev.pushErrorScope('validation');
    let scope: Promise<Any>;
    try {
      const e = dev.createCommandEncoder({ label: 'homes.swap' }), all = [k.w, k.h];
      e.copyTextureToTexture({ texture: z }, { texture: k.depth }, all);
      e.copyTextureToTexture({ texture: c }, { texture: k.color }, all);
      e.copyTextureToTexture({ texture: k.depth }, { texture: z }, all);
      const p = e.beginRenderPass({
        colorAttachments: colors.map((t) => ({ view: t.createView(), loadOp: 'load', storeOp: 'store' })),
        depthStencilAttachment: { view: z.createView(), depthLoadOp: 'load', depthStoreOp: 'store' },
      });
      p.setPipeline(pipe); p.setBindGroup(0, k.group); p.setBlendConstant([0.5, 0.5, 0.5, 0.5]); p.draw(3); p.end();
      e.finish();
    } finally { scope = dev.popErrorScope(); k.color.destroy(); k.depth.destroy(); }
    const err = await scope;
    if (err) throw new Error(err.message);
  }

  size(rc: Any): [number, number] { const c = this.be.get(rc.textures[0]).texture; return [c.width, c.height]; }

  private hold(rc: Any): Kept {
    const c = this.be.get(rc.textures[0]).texture, z = this.be.get(rc.depthTexture).texture, key = this.key(rc), k = this.kept;
    if (k && k.w === c.width && k.h === c.height && k.key === key) return k;
    this.free();
    return (this.kept = this.make(c, z, key, this.pipes.get(key)));
  }
  private make(c: Any, z: Any, key: string, pipe: Any): Kept {
    const dev = this.be.device, size = [c.width, c.height];
    const color = dev.createTexture({ label: 'homes.swap.color', size, format: c.format, usage: COPY_DST | BINDING });
    const depth = dev.createTexture({ label: 'homes.swap.depth', size, format: z.format, usage: COPY_SRC | COPY_DST });
    const group = dev.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: color.createView() }] });
    return { w: c.width, h: c.height, key, color, depth, group };
  }

  private between(rc: Any, copy: (enc: Any) => void) {
    const be = this.be, d = be.get(rc), desc = d.descriptor;
    d.currentPass.end();
    try { copy(d.encoder); } finally {
      for (const a of desc.colorAttachments) if (a) a.loadOp = 'load';
      desc.depthStencilAttachment.depthLoadOp = 'load';
      be._continueTimestampQuery?.(desc);
      d.currentPass = d.encoder.beginRenderPass(desc);
      be._resetRenderContextData(d);
    }
  }

  mix(rc: Any, [x, y, w, h]: Rect, share: number, weak: () => void, strong: () => void) {
    const be = this.be, k = this.hold(rc), c = be.get(rc.textures[0]).texture, z = be.get(rc.depthTexture).texture, all = [k.w, k.h];
    this.between(rc, (e) => e.copyTextureToTexture({ texture: z }, { texture: k.depth }, all));
    weak();
    this.between(rc, (e) => {
      e.copyTextureToTexture({ texture: c, origin: [x, y] }, { texture: k.color, origin: [x, y] }, [w, h]);
      e.copyTextureToTexture({ texture: k.depth }, { texture: z }, all);
    });
    strong();
    const d = be.get(rc), p = d.currentPass;
    p.setPipeline(this.pipes.get(k.key));
    p.setBindGroup(0, k.group);
    p.setScissorRect(x, y, w, h);
    p.setBlendConstant([share, share, share, share]);
    p.draw(3);
    p.setScissorRect(0, 0, k.w, k.h);
    p.setBlendConstant([0, 0, 0, 0]);
    be._resetRenderContextData(d);
  }

  free() { if (this.kept) { this.kept.color.destroy(); this.kept.depth.destroy(); this.kept = null; } }
}
