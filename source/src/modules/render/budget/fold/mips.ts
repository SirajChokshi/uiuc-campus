import type { N } from '../../tsl.ts';
import { COMPUTE, guarded, Kernel, STORED, submit } from './gpu.ts';

const SIDE = 8;
const PASS = { label: 'fold mips' };
const MOST = 6;

export const MIP_CODE = `
@group(0) @binding(0) var smp: sampler;
@group(0) @binding(1) var src: texture_2d<f32>;
@group(0) @binding(2) var dst: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(${SIDE}, ${SIDE})
fn foldMain(@builtin(global_invocation_id) id: vec3u) {
  let size = textureDimensions(dst);
  if (id.x >= size.x || id.y >= size.y) { return; }
  let st = (vec2f(id.xy) + 0.5) / vec2f(size);
  textureStore(dst, id.xy, textureSampleLevel(src, smp, st, 0.0));
}`;

interface Step { group: N; x: number; y: number }

export class Mips {
  private dev: N;
  private layout: N;
  private smp: N;
  private kernel: Kernel;
  private chains = new WeakMap<object, Step[]>();

  constructor(b: N, now: boolean) {
    const dev = (this.dev = b.device);
    this.smp = dev.createSampler({ minFilter: 'linear', magFilter: 'linear' });
    this.layout = dev.createBindGroupLayout({ entries: [
      { binding: 0, visibility: COMPUTE, sampler: {} },
      { binding: 1, visibility: COMPUTE, texture: { sampleType: 'float' } },
      { binding: 2, visibility: COMPUTE, storageTexture: { access: 'write-only', format: 'rgba16float' } },
    ] });
    this.kernel = new Kernel(dev, 'fold mips', MIP_CODE, [this.layout], now);
    const u = b.textureUtils, draw = u.generateMipmaps, self = this;
    u.generateMipmaps = function (t: N, enc: N = null) {
      if (self.kernel.pipe && (t.isRenderTargetTexture || t.isFramebufferTexture)) {
        const d = b.get(t), g = d.texture;
        if (g && g.usage & STORED && g.format === 'rgba16float' && g.mipLevelCount > 1 && (enc || g.mipLevelCount - 1 <= MOST) && g.depthOrArrayLayers === 1 && g.dimension === '2d' && !d.mipmapLayers?.size) {
          self.run(g, enc);
          return;
        }
      }
      return draw.call(this, t, enc);
    };
  }

  private run(g: N, enc: N) {
    let steps = this.chains.get(g);
    if (!steps) this.chains.set(g, (steps = guarded(this.dev, () => this.chain(g), (e) => { this.kernel.pipe = null; this.kernel.failed = true; console.warn('[fold] mips unavailable:', e.message); })));
    const e = enc ?? this.dev.createCommandEncoder(), pass = e.beginComputePass(PASS);
    pass.setPipeline(this.kernel.pipe);
    for (let i = 0; i < steps.length; i++) { const s = steps[i]; pass.setBindGroup(0, s.group); pass.dispatchWorkgroups(s.x, s.y); }
    pass.end();
    if (!enc) submit(this.dev, e);
  }

  private chain(g: N): Step[] {
    const view = (i: number) => g.createView({ dimension: '2d', baseMipLevel: i, mipLevelCount: 1 });
    const steps: Step[] = [];
    let above = view(0);
    for (let i = 1; i < g.mipLevelCount; i++) {
      const here = view(i), w = Math.max(1, g.width >> i), h = Math.max(1, g.height >> i);
      const group = this.dev.createBindGroup({ layout: this.layout, entries: [{ binding: 0, resource: this.smp }, { binding: 1, resource: above }, { binding: 2, resource: here }] });
      steps.push({ group, x: Math.ceil(w / SIDE), y: Math.ceil(h / SIDE) });
      above = here;
    }
    return steps;
  }
}
