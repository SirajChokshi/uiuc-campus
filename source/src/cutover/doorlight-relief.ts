import type { Any } from './api.ts';
import { bind, draw, pass, type Pass } from './inlight-gpu.ts';



const VS =   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}`;
const COPY =   `${VS}
@group(0) @binding(0) var z: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 { return textureLoad(z, vec2i(p.xy), 0); }`;
const BACK =   `${VS}
@group(0) @binding(0) var<uniform> u: vec4f;   // projection's depth terms
@group(0) @binding(1) var z: texture_depth_2d;
@group(0) @binding(2) var was: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @builtin(frag_depth) f32 {
  let q = vec2i(p.xy);
  let d = textureLoad(z, q, 0); let b = textureLoad(was, q, 0);
  if (d >= b - 1e-6) { return d; }
  let m = u.y / (d + u.x);
  let far = m + max(0.5, m * 0.05);
  return clamp(u.y / far - u.x, d, b);
}`;

const FORMAT: GPUTextureFormat = 'depth32float';

export class Relief {
  private dev: GPUDevice;
  private P: { copy: Pass; back: Pass } | null = null;
  private job: Promise<boolean> | null = null;
  private buf!: GPUBuffer;
  private U = new Float32Array(4);
  private K: Any = null;
  private held = false;

  constructor(dev: GPUDevice) { this.dev = dev; }

  prepare(): Promise<boolean> {
    return (this.job ??= Promise.all([pass(this.dev, 'doorlight.relief.copy', COPY, [], FORMAT), pass(this.dev, 'doorlight.relief', BACK, [], FORMAT)]).then(([copy, back]) => {
      this.buf = this.dev.createBuffer({ label: 'doorlight.relief', size: 16, usage: 0x48 });
      this.P = { copy, back };
      return true;
    }).catch((e) => { console.warn('[doorlight] movers keep their depth', e); return false; }));
  }

  around(h: Any, street: () => void) {
    this.held = false;
    if (!this.P || !h?.depth || !h.enc || !h.proj) { street(); return; }
    const d = this.dev, P = this.P;
    let K = this.K;
    if (!K || K.of !== h.depth || K.w !== h.width || K.h !== h.height) {
      this.free();
      const make = () => d.createTexture({ label: 'doorlight.relief', size: [h.width, h.height], format: FORMAT, usage: 0x14 });
      const a = make(), b = make(), av = a.createView(), bv = b.createView();
      const desc = (view: GPUTextureView) => ({ label: 'doorlight.relief', colorAttachments: [], depthStencilAttachment: { view, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } });
      K = this.K = { of: h.depth, w: h.width, h: h.height, a, b, view: bv, da: desc(av), db: desc(bv), ga: bind(d, P.copy, [h.depth]), gb: bind(d, P.back, [this.buf, h.depth, av]) };
    }
    this.U[0] = h.proj[10]; this.U[1] = h.proj[14];
    d.queue.writeBuffer(this.buf, 0, this.U);
    draw(h.enc, P.copy, K.ga, K.da);
    street();
    draw(h.enc, P.back, K.gb, K.db);
    this.held = true;
  }

  give(hook: Any) {
    const B = (globalThis as Any).__shellfix;
    if (this.held && hook && this.K && B?.to && hook.depth === B.to && B.from === this.K.of) {
      hook.depth = B.again(this.K.view) ?? this.K.view;
    } else if (this.held && hook && this.K && hook.depth === this.K.of) hook.depth = this.K.view;
    this.held = false;
  }
  end() { this.held = false; }
  free() { this.K?.a.destroy(); this.K?.b.destroy(); this.K = null; this.held = false; }
}
