import type { PeekLook } from '../modules/interiors/glass/peek-api.ts';
import type { Pixels } from '../modules/interiors/glass/peek-large.ts';
import type { Built, Faces } from '../modules/interiors/glass/peek-stopgap.ts';
import type { Any } from './api.ts';
import { ROW, inView, markBehind, uprightRow, type Glazing, type Pane } from './peek-glass.ts';
import { BOX, BOXES, EACH, FLOATS, ROOM, ROOM_BEHIND, WINS, lay } from './peek-wgsl.ts';

const HDR: GPUTextureFormat = 'rgba16float';
const SLICE = 3 << 20;
const OVER: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } };
const KEEP_A: GPUBlendState = { color: OVER.color, alpha: { srcFactor: 'zero', dstFactor: 'one' } };

export interface Hour { day: number[]; dusk: number; after: number; gain: number[]; look: number[] }
export interface Tune { day: number; night: number; mirror: number; graze: number; pass: number; debug: number }

interface Part { vb: GPUBuffer; ib: GPUBuffer; count: number; first: number; wide: boolean; pipe: number; group: GPUBindGroup }
export interface View {
  glazing: Glazing; share: number; parts: Part[]; buf: GPUBuffer; U: Float32Array; mask: GPUTexture; owned: { destroy(): void }[];
  mb: number; tris: number; group: GPUBindGroup | null; of: unknown; z?: unknown; seen: Pane[]; n: number; rect: number[];
  cut: boolean;
}

const next = () => new Promise<void>((r) => setTimeout(r, 0));
const bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer as ArrayBuffer, a.byteOffset, a.byteLength);

function mul(a: ArrayLike<number>, b: ArrayLike<number>, o: Float32Array, at: number) {
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[at + c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
}

const MIP =   `
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
struct V { @builtin(position) p: vec4f, @location(0) uv: vec2f };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let q = vec2f(f32(i & 1u), f32(i >> 1u)) * 2.0; return V(vec4f(q * 2.0 - 1.0, 0.0, 1.0), vec2f(q.x, 1.0 - q.y)); }
@fragment fn fs(v: V) -> @location(0) vec4f { return textureSample(src, smp, v.uv); }`;

export class Painter {
  readonly stats = { frames: 0, ms: 0, worst: 0, draws: 0, tris: 0, cover: 0, views: 0, windows: 0, cut: 0, targetMB: 0 };
  readonly views: View[] = [];
  hour: Hour = { day: [1, 1, 1], dusk: 0, after: 0, gain: [0.25, 0.6, 0.16], look: [1.3, 1.3, 1.5] };
  gain = 1;
  on = true;
  before: (() => void) | null = null;
  private dev: GPUDevice; private app: Any; private P: Any; private tune: Tune;
  private pipes: GPURenderPipeline[] = []; private behind: Promise<GPURenderPipeline[]> | null = null; private behindPipes: GPURenderPipeline[] = [];
  private make!: (module: GPUShaderModule, label: string, cullMode: GPUCullMode, soft?: boolean) => Promise<GPURenderPipeline>; private layPipe!: GPURenderPipeline; private mip!: GPURenderPipeline;
  private roomL!: GPUBindGroupLayout; private layL!: GPUBindGroupLayout;
  private rep: GPUSampler; private lin: GPUSampler;
  private none: GPUTextureView;
  private T: { w: number; h: number; c: GPUTexture; z: GPUTexture; cv: GPUTextureView; zv: GPUTextureView } | null = null;
  private steady = new Float32Array(16); private proj = new Float32Array(16);
  private idle = 0; private sent = 0; private armed = false;

  constructor(app: Any, tune: Tune) {
    this.app = app; this.dev = app.device; this.P = app.peek; this.tune = tune;
    this.rep = this.dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', maxAnisotropy: 4 });
    this.lin = this.dev.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    const t = this.dev.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 6 });
    this.none = t.createView();
  }

  async open() {
    const d = this.dev, F = 2, VF = 3;
    const tex = (binding: number, texture: GPUTextureBindingLayout = {}): GPUBindGroupLayoutEntry => ({ binding, visibility: F, texture });
    const uni = { binding: 0, visibility: VF, buffer: {} };
    this.roomL = d.createBindGroupLayout({ entries: [uni, { binding: 1, visibility: F, sampler: {} }, { binding: 2, visibility: F, sampler: {} }, tex(3, { viewDimension: '2d-array' }), tex(4), tex(5), tex(6), tex(7)] });
    this.layL = d.createBindGroupLayout({ entries: [uni, tex(1), tex(2, { sampleType: 'depth' }), tex(3, { sampleType: 'depth' }), tex(4), tex(5), tex(6)] });
    const room = d.createShaderModule({ label: 'peek.room', code: ROOM }), motion = !!this.app.shade.ultra.motion?.tex;
    const L = d.createPipelineLayout({ bindGroupLayouts: [this.roomL] });
    this.make = (module, label, cullMode, soft = false) => d.createRenderPipelineAsync({
      label, layout: L, vertex: { module, entryPoint: 'vs', buffers: [{ arrayStride: 64, attributes: [0, 1, 2, 3].map((i) => ({ shaderLocation: i, offset: i * 16, format: 'float32x4' as const })) }] }, primitive: { cullMode },
      fragment: { module, entryPoint: soft ? 'soft' : 'fs', targets: [{ format: HDR, ...(soft && { blend: OVER }) }] },
      depthStencil: { format: 'depth32float', depthWriteEnabled: !soft, depthCompare: 'less' },
    });
    const lm = d.createShaderModule({ label: 'peek.lay', code: lay(motion) }), mm = d.createShaderModule({ label: 'peek.mip', code: MIP });
    const [a, b, c, l, m] = await Promise.all([
      this.make(room, 'peek.room', 'back'), this.make(room, 'peek.both', 'none'), this.make(room, 'peek.sign', 'back', true),
      d.createRenderPipelineAsync({ label: 'peek.lay', layout: d.createPipelineLayout({ bindGroupLayouts: [this.layL] }), vertex: { module: lm, entryPoint: 'vs' },
        fragment: { module: lm, entryPoint: 'fs', targets: [{ format: HDR, blend: KEEP_A }, ...(motion ? [{ format: 'rg16float' as const }] : [])] } }),
      d.createRenderPipelineAsync({ label: 'peek.mip', layout: 'auto', vertex: { module: mm, entryPoint: 'vs' }, fragment: { module: mm, entryPoint: 'fs', targets: [{ format: 'rgba8unorm-srgb' }] } }),
    ]);
    this.pipes = [a, b, c]; this.layPipe = l; this.mip = m;
    this.P.cut?.prepare();
  }

  private openBehind() {
    return (this.behind ??= (() => {
      const m = this.dev.createShaderModule({ label: 'peek.behind', code: ROOM_BEHIND });
      return Promise.all([this.make(m, 'peek.behind', 'back'), this.make(m, 'peek.behind.both', 'none'), this.make(m, 'peek.behind.sign', 'back', true)]).then((p) => (this.behindPipes = p));
    })());
  }

  async upload(B: Built, at: number[], look: PeekLook, glazing: Glazing, signal: AbortSignal, now = false): Promise<View> {
    const d = this.dev, owned: { destroy(): void }[] = [];
    let spent = 0, total = 0;
    const pace = async (n: number) => { total += n; spent += n; if (spent > SLICE && !now) { spent = 0; await next(); signal.throwIfAborted(); } };
    const keep = <T extends { destroy(): void }>(x: T) => (owned.push(x), x);
    const image = async (w: number, h: number, layers: number, px: ArrayBufferView, srgb: boolean, mips: boolean) => {
      const levels = mips ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, per = w * h * 4, src = bytes(px);
      const t = keep(d.createTexture({ label: 'peek', size: [w, h, layers], format: srgb ? 'rgba8unorm-srgb' : 'rgba8unorm', mipLevelCount: levels, usage: 0x16 }));
      for (let l = 0; l < layers; l++) {
        d.queue.writeTexture({ texture: t, origin: [0, 0, l] }, src, { offset: l * per, bytesPerRow: w * 4 }, [w, h, 1]);
        if (levels > 1) {
          const enc = d.createCommandEncoder();
          for (let i = 1; i < levels; i++) {
            const v = (k: number) => t.createView({ dimension: '2d', baseMipLevel: k, mipLevelCount: 1, baseArrayLayer: l, arrayLayerCount: 1 });
            const e = enc.beginRenderPass({ colorAttachments: [{ view: v(i), loadOp: 'clear', storeOp: 'store' }] });
            e.setPipeline(this.mip); e.setBindGroup(0, d.createBindGroup({ layout: this.mip.getBindGroupLayout(0), entries: [{ binding: 0, resource: v(i - 1) }, { binding: 1, resource: this.lin }] }));
            e.draw(3); e.end();
          }
          d.queue.submit([enc.finish()]);
        }
        await pace(per * (mips ? 1.34 : 1));
      }
      return t.createView(layers > 1 || px === B.colors.data ? { dimension: '2d-array' } : {});
    };
    const flat = (m: Pixels | null | undefined, srgb: boolean, mips = false) => (m ? image(m.w, m.h, 1, m.px, srgb, mips) : Promise.resolve(this.none));
    try {
      markBehind(glazing.panes, B.faces.v, at);
      for (const s of B.signs) markBehind(glazing.panes, s.faces.v, at);
      if (glazing.panes.some((p) => p.behind)) await this.openBehind();
      const colors = await image(B.colors.side, B.colors.side, B.colors.layers, B.colors.data, true, true);
      const lamps = await flat(B.lamps, B.srgb), sky = await flat(B.sky, B.srgb), eve = await flat(B.night?.map, true);
      const U = new Float32Array(FLOATS), buf = keep(d.createBuffer({ size: U.byteLength, usage: 0x48 }));
      const group = (sign: GPUTextureView) => d.createBindGroup({ layout: this.roomL, entries: [{ buffer: buf }, this.rep, this.lin, colors, lamps, sky, eve, sign].map((resource, binding) => ({ binding, resource })) });
      const parts: Part[] = [];
      let tris = 0;
      const add = async (f: Faces, g: GPUBindGroup, soft: boolean) => {
        if (!f.i.length) return;
        const wide = f.v.length / 16 >= 65536, ix = wide ? f.i : Uint16Array.from(f.i.length & 1 ? [...f.i, 0] : f.i);
        const vb = keep(d.createBuffer({ size: f.v.byteLength, usage: 0x28 })), ib = keep(d.createBuffer({ size: ix.byteLength, usage: 0x18 }));
        for (let o = 0; o < f.v.byteLength; o += SLICE) { const n = Math.min(SLICE, f.v.byteLength - o); d.queue.writeBuffer(vb, o, f.v.buffer as ArrayBuffer, f.v.byteOffset + o, n); await pace(n); }
        d.queue.writeBuffer(ib, 0, ix.buffer as ArrayBuffer, ix.byteOffset, ix.byteLength); await pace(ix.byteLength);
        const both = soft ? 0 : f.both ?? 0;
        if (f.i.length > both) parts.push({ vb, ib, first: both, count: f.i.length - both, wide, pipe: soft ? 2 : 0, group: g });
        if (both) parts.push({ vb, ib, first: 0, count: both, wide, pipe: 1, group: g });
        tris += f.i.length / 3;
      };
      await add(B.faces, group(this.none), false);
      for (const s of B.signs) await add(s.faces, group(await flat(s.img, true, true)), true);
      const A = glazing.atlas, mask = keep(d.createTexture({ label: 'peek.mask', size: [A.w, A.h], format: 'rgba8unorm', usage: 6 }));
      d.queue.writeTexture({ texture: mask }, A.px as Uint8Array<ArrayBuffer>, { bytesPerRow: A.w * 4 }, [A.w, A.h]);
      const row = (i: number, v: ArrayLike<number>, w = 0) => { U[i * 4] = v[0]; U[i * 4 + 1] = v[1]; U[i * 4 + 2] = v[2] ?? 0; U[i * 4 + 3] = w; };
      const kept = glazing.kept.slice(0, BOXES / 2), clear = glazing.clear.slice(0, BOXES - kept.length);
      row(13, at); row(17, B.gain, B.cut ? 0.4 : -1);
      row(18, look.tint ?? B.warm, look.contrast ?? 1); row(19, [look.day ?? 1, look.night ?? 1, clear.length], kept.length); row(20, look.dayTint ?? [1, 1, 1], glazing.pressed ? 1 : 0);
      if (B.night) row(21, B.night.keep, B.night.tinted ? 1 : 0);
      row(22, [B.night?.gain ?? 0, B.night ? 1 : 0]);
      [...clear, ...kept].forEach((k, i) => { row(BOX + i * 2, k.min); row(BOX + i * 2 + 1, k.max); });
      return { glazing, share: 0, parts, buf, U, mask, owned, mb: total / 1048576, tris, group: null, of: null, seen: [], n: 0, rect: [0, 0, 0, 0], cut: false };
    } catch (e) { for (const x of owned) x.destroy(); throw e; }
  }

  show(v: View) {
    if (!this.views.includes(v)) this.views.push(v);
    this.P.begin = this.begin; this.P.draw = this.draw;
  }
  hide(v: View) {
    const i = this.views.indexOf(v);
    if (i >= 0) this.views.splice(i, 1);
    this.uncut(v);
    if (!this.views.length) { this.P.begin = this.armed ? this.begin : null; this.P.draw = null; if (this.sent) { this.P.send(0); this.sent = 0; } this.idleNow(); }
  }
  arm(on: boolean) {
    if (on === this.armed) return;
    this.armed = on;
    if (!this.views.length) this.P.begin = on ? this.begin : null;
  }
  warm(v: View) {
    const G = v.glazing, T = this.app.shade?.targets;
    if (G.stand.length) this.P.cut?.warm?.(G, { mats: G.stand, clear: G.clear, keep: G.kept });
    if (T?.w && T.h) this.target(T.w, T.h);
  }
  private target(w: number, h: number) {
    if (this.T && this.T.w === w && this.T.h === h) return this.T;
    this.T?.c.destroy(); this.T?.z.destroy();
    const d = this.dev, c = d.createTexture({ label: 'peek.room', size: [w, h], format: HDR, usage: 0x14 }), z = d.createTexture({ label: 'peek.depth', size: [w, h], format: 'depth32float', usage: 0x14 });
    this.T = { w, h, c, z, cv: c.createView(), zv: z.createView() };
    this.stats.targetMB = Math.round((w * h * 12) / 1048576);
    return this.T;
  }
  private idleNow() { const S = this.stats; S.views = S.draws = S.tris = S.cover = S.windows = S.cut = 0; }
  private uncut(v: View) { if (v.cut) { v.cut = false; this.P.cut.set(v, null); } }
  free(v: View) { this.hide(v); this.P.cut?.warm?.(v.glazing, null); for (const x of v.owned.splice(0)) x.destroy(); }
  rest(dt: number) {
    if (this.views.length || this.armed || !this.T) { this.idle = 0; return; }
    if ((this.idle += dt) > 10) { this.T.c.destroy(); this.T.z.destroy(); this.T = null; this.stats.targetMB = 0; }
  }

  private begin = (f: Any) => {
    const t0 = performance.now(), P = this.P, R: Float32Array = P.rows, K = this.tune;
    this.before?.();
    let n = 0, seen = 0;
    for (const v of this.views) {
      v.n = this.on && v.share > 0 ? inView(v.glazing.panes, f.eye, f.viewProj, f.width, f.height, EACH, v.seen, v.rect) : 0;
      seen += v.n;
      const G = v.glazing, cut = v.n > 0 && v.share >= 1 && G.stand.length > 0 && !!P.cut?.ready;
      if (cut && !v.cut) { v.cut = true; P.cut.set(v, { key: G, mats: G.stand, clear: G.clear, keep: G.kept }); } else if (!cut) this.uncut(v);
      for (let i = 0; i < v.n; i++) {
        const g = v.seen[i].glass;
        for (let j = 0; j < g.length && n < P.most; j += 12) {
          const o = (P.head + n++ * P.per) * 4;
          for (let k = 0; k < 12; k++) R[o + k] = g[j + k];
          if (g[j + 11] && !P.leans) uprightRow(g, j, R, o);
          R[o + 8] = v.share;
        }
      }
    }
    R[2] = this.hour.dusk; R[3] = K.mirror; R[4] = K.pass; R[5] = K.graze;
    if (n || this.sent) P.send(n);
    this.sent = n; this.seen = seen;
    this.spent = performance.now() - t0;
  };
  private spent = 0; private seen = 0;

  private draw = (enc: GPUCommandEncoder, f: Any, F: Any) => {
    this.idleNow();
    if (!this.seen) return;
    const t0 = performance.now(), d = this.dev, S = this.stats, H = this.hour, K = this.tune;
    const T = this.target(F.w, F.h), M = f.view, J = f.proj, rt = this.app.shade.ultra.shared.rTemporal;
    this.proj.set(J); this.proj[8] = this.proj[9] = 0;
    mul(this.proj, M, this.steady, 0);
    for (const v of this.views) {
      if (!v.n) continue;
      const U = v.U, G = v.glazing;
      const VP = f.viewProj;
      for (let k = 0; k < 12; k++) U[k] = VP[k];
      for (let k = 0; k < 4; k++) U[12 + k] = VP[k] * U[52] + VP[4 + k] * U[53] + VP[8 + k] * U[54] + VP[12 + k];
      U.set(this.steady, 16); U.set(rt?.prevViewProj ?? this.steady, 32);
      U[48] = f.eye[0]; U[49] = f.eye[1]; U[50] = f.eye[2]; U[51] = v.share; U[55] = v.n;
      U.set(H.day, 56); U[59] = H.dusk; U.set(H.gain, 60); U[63] = H.after; U.set(H.look, 64);
      U[67] = this.gain * (K.day + (K.night - K.day) * H.dusk);
      U[90] = G.stand.length && !(v.cut && (this.P.cut.took?.(v) ?? 1) > 0) ? 1 : 0; U[91] = K.debug; U[92] = K.mirror; U[93] = K.graze; U[94] = K.pass;
      U[96] = F.w; U[97] = F.h; U[98] = J[10]; U[99] = J[14];
      for (let k = 0; k < 3; k++) { U[100 + k] = M[k * 4] / J[0]; U[104 + k] = M[k * 4 + 1] / J[5]; U[108 + k] = -M[k * 4 + 2]; }
      U[103] = -J[8]; U[107] = -J[9];
      for (let i = 0; i < v.n; i++) U.set(v.seen[i].rows, WINS * 4 + i * ROW);
      d.queue.writeBuffer(v.buf, 0, U as Float32Array<ArrayBuffer>, 0, WINS * 4 + v.n * ROW);
      if (v.of !== T || v.z !== F.depth) {
        v.of = T; v.z = F.depth;
        v.group = d.createBindGroup({ layout: this.layL, entries: [{ buffer: v.buf }, T.cv, T.zv, F.depth, F.g0, F.g1, v.mask.createView()].map((resource, binding) => ({ binding, resource })) });
      }
      const [x, y, w, h] = v.rect;
      let e = enc.beginRenderPass({ label: 'peek.room', colorAttachments: [{ view: T.cv, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }], depthStencilAttachment: { view: T.zv, depthLoadOp: 'clear', depthClearValue: 1, depthStoreOp: 'store' } });
      e.setScissorRect(x, y, w, h);
      const pipes = v.seen.some((p) => p.behind) ? this.behindPipes : this.pipes;
      for (const p of v.parts) {
        e.setPipeline(pipes[p.pipe]); e.setBindGroup(0, p.group); e.setVertexBuffer(0, p.vb); e.setIndexBuffer(p.ib, p.wide ? 'uint32' : 'uint16');
        e.drawIndexed(p.count, 1, p.first);
      }
      e.end();
      const to: GPURenderPassColorAttachment[] = [{ view: F.color, loadOp: 'load', storeOp: 'store' }];
      if (F.motion) to.push({ view: F.motion, loadOp: 'load', storeOp: 'store' });
      e = enc.beginRenderPass({ label: 'peek.lay', colorAttachments: to });
      e.setScissorRect(x, y, w, h); e.setPipeline(this.layPipe); e.setBindGroup(0, v.group); e.draw(3); e.end();
      S.views++; S.draws += v.parts.length + 1; S.tris += v.tris; S.cover += (w * h) / (F.w * F.h); S.windows += v.n;
    }
    S.cut = this.P.cut?.tris ?? 0;
    const ms = this.spent + performance.now() - t0;
    S.frames++; S.ms += ms; S.worst = Math.max(S.worst, ms);
  };
}
