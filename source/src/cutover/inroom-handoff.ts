import type { Any } from './api.ts';
import { bind, draw, into, pass, type Pass } from './inlight-gpu.ts';
import { SHARE, seedWGSL } from './inlight-wgsl.ts';
import { crossing, inroom } from './inroom.ts';



const NAMES = ['output', 'normal', 'albedo', 'indirect'];
export const MATTE = 0.7;

const DECODE = SHARE.slice(SHARE.indexOf('fn check'), SHARE.indexOf('@fragment'));
const BODY = /let c = textureLoad\(raw[\s\S]*?(?=return vec4f\(s)/.exec(SHARE)![0];

export function handoffWGSL(gbuf: boolean, albedo: boolean) {
  let s = seedWGSL(NAMES, gbuf, albedo);
  const swap = (a: string | RegExp, b: string) => { const t = s.replace(a, () => b); if (t === s) throw new Error(`inroom: seed shader changed near ${a}`); s = t; };
  swap('struct U { view: mat4x4f, toWorld: mat4x4f, k: vec4f, at: vec4f };', 'struct U { view: mat4x4f, toWorld: mat4x4f, k: vec4f, at: vec4f, m: vec4f };');
  swap('var share: texture_2d<f32>;', 'var raw: texture_2d<f32>;');
  swap('struct O {', `${DECODE}fn shareAt(q: vec2i) -> f32 {\n  let p = vec2f(q);\n  ${BODY}  // As the 8-bit target of the separate pass held it.
  return round(s * 255.0) / 255.0;\n}\nstruct O {`);
  swap('let sn = vec2f(textureDimensions(share));', 'let sn = vec2f(textureDimensions(raw));');
  swap('textureLoad(share, vec2i(min(p.xy * u.k.yz * sn, sn - 1.0)), 0).r', 'shareAt(vec2i(min(p.xy * u.k.yz * sn, sn - 1.0)))');
  if (gbuf) swap('rough = max(a.z, 0.5);', 'rough = max(a.z, u.m.x);');
  return s;
}

const NOTHING = { setPipeline() {}, setBindGroup() {}, draw() {}, end() {} };

export interface Host { dev: GPUDevice; r: Any; E: Any; U: Float32Array; cells: GPUBuffer | null; empty: GPUBuffer; hook: Any; mine: Any; sight: Any; opaque(h: Any): void; seed(t: Any): boolean }

export class Handoff {
  private host: Host;
  private P: Pass;
  private buf: GPUBuffer;
  private U = new Float32Array(44);
  private raw: GPUTextureView | null = null;
  private pinned: GPUTextureView | null = null;
  private layout: GPUBindGroupLayout | null = null;
  private groups = new Map<GPUTextureView, GPUBindGroup>();
  private key: Any[] = [];
  private desc: GPURenderPassDescriptor | null = null;
  on = false;

  private constructor(host: Host, P: Pass) {
    this.host = host; this.P = P;
    this.buf = host.dev.createBuffer({ size: 176, usage: 0x48 });
  }

  static async attach(host: Host, depth: GPUTextureFormat): Promise<Handoff | null> {
    const app = host.E.app, S = app.shade, I = S.ultra?.targets?.();
    if (!I?.color?.view || I.color.view === I.out?.view || !host.mine?.opaque || typeof host.opaque !== 'function' || typeof host.seed !== 'function') return null;
    let H: Handoff;
    try {
      H = new Handoff(host, await pass(host.dev, 'inroom.handoff', handoffWGSL(!!S.slots?.[0], !!S.slots?.[1]), NAMES.map((n) => (n === 'albedo' ? 'rgba8unorm' : 'rgba16float')), depth));
    } catch (e) { console.warn('[inroom] keeping the separate passes', e); return null; }
    const opaque = host.opaque, seed = host.seed;
    Object.defineProperty(host.mine, 'direct', { configurable: true, get: () => H.on });
    host.opaque = function (h: Any) {
      H.on = inroom.on.handoff && app.solo === host.mine && !crossing();
      if (!H.on) return opaque.call(host, h);
      const enc = h.enc;
      h.enc = H.without(enc);
      try { opaque.call(host, h); } finally { h.enc = enc; }
      H.opaque(h);
    };
    host.seed = function (t: Any) { return H.on && host.hook ? H.seed(t) : seed.call(host, t); };
    return H;
  }

  private without(enc: Any) {
    this.enc = enc;
    if (this.of !== enc) {
      this.of = enc;
      const begin = (d: GPURenderPassDescriptor) => (d?.label === 'inlight.share' ? NOTHING : this.enc.beginRenderPass(d));
      this.thin = new Proxy(enc, { get: (t, k) => { if (k === 'beginRenderPass') return begin; const v = t[k]; return typeof v === 'function' ? v.bind(t) : v; } });
    }
    return this.thin;
  }
  private enc: Any = null;
  private of: Any = null;
  private thin: Any = null;

  opaque(h: Any) {
    this.raw = h.color;
    if (this.pinned === h.color) return;
    this.pinned = h.color;
    const d = this.host.dev;
    this.layout ??= d.createBindGroupLayout({ entries: [{ binding: 0, visibility: 2, texture: {} }] });
    d.createBindGroup({ layout: this.layout, entries: [{ binding: 0, resource: h.color }] });
  }

  seed(t: Any): boolean {
    const H = this.host, h = H.hook, raw = this.raw;
    if (!h || !raw || t.width !== h.width || t.height !== h.height) return false;
    const U = this.U, dev = H.dev;
    U.set(H.U, 0); U[40] = inroom.on.gloss ? MATTE : 0.5;
    dev.queue.writeBuffer(this.buf, 0, U);
    const be = H.r.backend, tex: GPUTexture[] = [...t.textures, t.depthTexture].map((x: Any) => be.get(x).texture);
    const cells = H.cells ?? H.empty, key = [raw, h.depth, h.g0, h.g1, cells, ...tex];
    if (key.some((k, i) => k !== this.key[i])) {
      this.key = key; this.groups.clear();
      const v = tex.map((x) => x.createView());
      this.desc = { label: 'inroom.handoff', colorAttachments: v.slice(0, -1).map(into), depthStencilAttachment: { view: v[v.length - 1], depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } };
    }
    const color: GPUTextureView = h.color;
    let g = this.groups.get(color);
    if (!g) {
      if (this.groups.size > 4) this.groups.clear();
      this.groups.set(color, (g = bind(dev, this.P, [this.buf, color, h.depth, raw, h.g0, h.g1, cells])));
    }
    const enc = dev.createCommandEncoder();
    draw(enc, this.P, g, this.desc!);
    dev.queue.submit([enc.finish()]);
    inroom.stats.folded++;
    return true;
  }
}
