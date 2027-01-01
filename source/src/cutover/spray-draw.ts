import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';
import { SEGMENTS, STRIDE, PUFF, type Fountains, type Plumes } from './spray-pieces.ts';
import type { Chain, Texels } from './spray-texels.ts';
import type { Ring } from './spray-water.ts';
import { surfaceOf } from './spray-hooks.ts';
import { ARCS, type Arcs } from './spray-arcs.ts';
import { basinCode } from './spray-basin-wgsl.ts';
import type { Mesh } from './spray-data.ts';
import { FLOW, LATER } from './spray-later-wgsl.ts';
import { ATLAS_W, BASIN_STRIDE, FLOW_STRIDE, bytes, flowColors, flowMesh, mips, TRIMS, type Basins, type Built } from './spray-models.ts';
import { wakeCode } from './spray-wake-wgsl.ts';
import { CASCADES, COPY, FLOATS, HEAD, JETS, LAMPS, RINGS, SPRAY, VAPOUR } from './spray-wgsl.ts';

const HDR: GPUTextureFormat = 'rgba16float';
const OVER: GPUBlendState = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha', operation: 'add' }, alpha: { srcFactor: 'zero', dstFactor: 'one', operation: 'add' } };
const AT_CSM = HEAD * 4, AT_LAMP = AT_CSM + CASCADES * 16, AT_RING = AT_LAMP + LAMPS * 12, AT_RUN = AT_RING + RINGS * 4, AT_JET = AT_RUN + RINGS * 4, AT_REACH = AT_JET + JETS * 4;
export const JET = 5;
export const RAIN_REACH = 60;
const lum = (c: ArrayLike<number>, o = 0) => 0.2126 * c[o] + 0.7152 * c[o + 1] + 0.0722 * c[o + 2];
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

const level = (light: number, amb: number, up: number) => (light * Math.max(up, 0.1)) / Math.PI + amb;

class Store {
  buf: GPUBuffer;
  private dev: GPUDevice; private usage: number;
  constructor(dev: GPUDevice, size: number, usage = 0x88) { this.dev = dev; this.usage = usage; this.buf = dev.createBuffer({ size: Math.max(64, size), usage }); }
  put(a: Float32Array | Uint32Array, n: number) {
    const grown = a.byteLength > this.buf.size;
    if (grown) { this.buf.destroy(); this.buf = this.dev.createBuffer({ size: a.byteLength, usage: this.usage }); }
    if (n) this.dev.queue.writeBuffer(this.buf, 0, a as Float32Array<ArrayBuffer>, 0, n);
    return grown;
  }
}

interface Kit { pipe: GPURenderPipeline; layout: GPUBindGroupLayout; group?: GPUBindGroup }

export interface Air { time: number; windX: number; windZ: number; reach: number; rings: Ring[]; jets: number[]; nJets: number; rain: number; pond: number; runs: boolean; kind: number; sunY: number }

export interface Later { jets: boolean; trail: boolean; flows: Fountains['flows']; basins: Basins | null; steps: number; rich: boolean; arcs: Arcs[] }
interface Flowing { b: Built; v: GPUBuffer; i: GPUBuffer; group: GPUBindGroup; on: boolean; pipe: GPURenderPipeline; reach: number; alone: boolean }

export class SprayDraw {
  tune = { rings: 1, bend: 1, spray: 1, light: 1, vapour: 1 };
  readonly stats = { frames: 0, copies: 0 };
  readonly surface: ReturnType<typeof surfaceOf>;
  readonly eye = new THREE.Vector3();
  private dev: GPUDevice; private app: Any; private X: Any;
  private U = new Float32Array(FLOATS);
  private ubuf: GPUBuffer;
  private tile: GPUSampler; private edge: GPUSampler; private cmp: GPUSampler;
  private csm: GPUTextureView; private cascades: number;
  private blank: GPUTextureView; private none: GPUTextureView;
  private tex!: { spray: GPUTextureView; noise: GPUTextureView; puff: GPUTextureView; waves?: GPUTextureView; ripples?: GPUTextureView };
  private later: Later;
  private flows: Flowing[] = [];
  private basin?: Kit; private atlas?: GPUTextureView; private bv?: Store; private bi?: Store; private stirred = false;
  private spray!: Kit; private filled = false; private vapour!: Kit; private wake!: Kit; private copy!: Kit;
  private pieces: Store; private puffs: Store;
  private gbuf: boolean;
  private held: { w: number; h: number; t: GPUTexture; v: GPUTextureView } | null = null;
  private idle = 0;
  private copies = new Map<GPUTextureView, GPUBindGroup>();
  private forDepth: GPUTextureView | null = null;
  private desc: GPURenderPassDescriptor = { label: 'spray', colorAttachments: [{ view: null!, loadOp: 'load', storeOp: 'store' }], depthStencilAttachment: { view: null!, depthReadOnly: true } };
  private flat: GPURenderPassDescriptor = { label: 'spray.wake', colorAttachments: [{ view: null!, loadOp: 'load', storeOp: 'store' }] };
  private view = new THREE.Matrix4(); private proj = new THREE.Matrix4(); private vp = new THREE.Matrix4(); private m = new THREE.Matrix4();
  private frustum = new THREE.Frustum(); private ball = new THREE.Sphere(); private v4 = new THREE.Vector4();
  private box = [0, 0, 0, 0];
  private home: number; private gain: number;

  constructor(app: Any, later: Later) {
    this.later = later; this.surface = surfaceOf(app);
    this.app = app; this.dev = app.device; this.X = app.shade.ultra;
    const d = this.dev, X = this.X;
    this.ubuf = d.createBuffer({ size: FLOATS * 4, usage: 0x48 });
    this.pieces = new Store(d, 1024 * STRIDE * 4); this.puffs = new Store(d, 64);
    this.tile = d.createSampler({ addressModeU: 'repeat', addressModeV: 'repeat', magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', maxAnisotropy: 4 });
    this.edge = d.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' });
    this.cmp = d.createSampler({ compare: 'less-equal', magFilter: 'linear', minFilter: 'linear' });
    this.cascades = X.csm?.tex?.t ? Math.min(CASCADES, X.csm.slots?.length ?? 0) : 0;
    this.csm = (this.cascades ? X.csm.tex.t : d.createTexture({ size: [1, 1, 2], format: 'depth32float', usage: 0x14 })).createView({ dimension: '2d-array' });
    this.none = d.createTexture({ size: [1, 1], format: 'depth32float', usage: 0x14 }).createView();
    this.blank = d.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 0x04 }).createView();
    this.gbuf = !!app.shade.slots?.[0];
    const ref = app.envlink?.ref;
    this.home = ref ? level(lum(ref.light), lum(ref.ambient), ref.sun[1]) : level(lum(X.U, X.AT.light), lum(X.U, X.AT.amb), X.L.sun[1]);
    const own = ref ? lum(ref.game.light) : 0;
    this.gain = own > 0.5 ? lum(ref.light) / own : 1.2;
  }

  async open(t: Texels) {
    const d = this.dev;
    const up = (c: Chain) => {
      const tex = d.createTexture({ label: 'spray', size: [c.n, c.n], format: 'rgba8unorm', mipLevelCount: c.levels.length, usage: 0x06 });
      c.levels.forEach((l, i) => { const n = Math.max(1, c.n >> i); d.queue.writeTexture({ texture: tex, mipLevel: i }, l, { bytesPerRow: n * 4 }, [n, n]); });
      return tex.createView();
    };
    this.tex = { spray: up(t.spray), noise: up(t.noise), puff: up(t.puff), waves: t.waves && up(t.waves), ripples: t.ripples && up(t.ripples) };
    const V = 1, F = 2, VF = 3;
    const e = (binding: number, visibility: number, r: Partial<GPUBindGroupLayoutEntry>): GPUBindGroupLayoutEntry => ({ binding, visibility, ...r });
    const tex = (binding: number, sampleType: GPUTextureSampleType = 'float', viewDimension: GPUTextureViewDimension = '2d') => e(binding, F, { texture: { sampleType, viewDimension } });
    const smp = (binding: number) => e(binding, F, { sampler: {} });
    const store = e(5, V, { buffer: { type: 'read-only-storage' } });
    const common = [e(0, VF, { buffer: {} }), smp(1), e(2, VF, { texture: { sampleType: 'depth', viewDimension: '2d-array' } }), e(3, VF, { sampler: { type: 'comparison' } }), tex(4, 'depth')];
    const kit = async (label: string, code: string, entries: GPUBindGroupLayoutEntry[], o: { strip?: boolean; over?: boolean; depth?: boolean; mask?: number; verts?: number[] } = {}): Promise<Kit> => {
      let at = 0;
      const buffers: GPUVertexBufferLayout[] = o.verts ? [{ arrayStride: o.verts.reduce((a, b) => a + b, 0) * 4, attributes: o.verts.map((n, shaderLocation) => { const offset = at; at += n * 4; return { shaderLocation, offset, format: `float32x${n}` as GPUVertexFormat }; }) }] : [];
      const layout = d.createBindGroupLayout({ label, entries }), module = d.createShaderModule({ label, code });
      const pipe = await d.createRenderPipelineAsync({
        label, layout: d.createPipelineLayout({ bindGroupLayouts: [layout] }),
        vertex: { module, entryPoint: 'vs', buffers },
        fragment: { module, entryPoint: 'fs', targets: [{ format: HDR, ...(o.over && { blend: OVER }), ...(o.mask !== undefined && { writeMask: o.mask }) }] },
        primitive: { topology: o.strip ? 'triangle-strip' : 'triangle-list' },
        ...(o.depth && { depthStencil: { format: 'depth32float' as const, depthWriteEnabled: false, depthCompare: 'less-equal' as const } }),
      });
      return { pipe, layout };
    };
    [this.spray, this.vapour, this.wake, this.copy] = await Promise.all([
      kit('spray.jets', this.later.jets ? LATER : SPRAY, [...common, store, tex(6)], { strip: true, over: true, depth: true }),
      kit('spray.vapour', VAPOUR, [...common, store, tex(6), smp(7)], { strip: true, over: true, depth: true }),
      kit('spray.wake', wakeCode(this.later.trail), [...common, tex(5), tex(6), smp(7), tex(8, 'unfilterable-float'), tex(9)], { strip: true, mask: 0x7 }),
      kit('spray.copy', COPY, [tex(0, 'unfilterable-float')]),
    ]);
    const L = this.later;
    if (L.flows.length) {
      const k = await kit('spray.flow', FLOW, [...common, e(5, F, { buffer: { type: 'read-only-storage' } }), tex(6), smp(7)], { over: true, depth: true, verts: [3, 3, 2, 4] });
      const trim = (f: Later['flows'][number]) => (f.alone && Object.hasOwn(TRIMS, f.o.id) ? TRIMS[f.o.id] : undefined);
      const colors = new Store(d, L.flows.length * 32);
      colors.put(Float32Array.from(L.flows.flatMap((f) => flowColors(f.mesh, trim(f)))), L.flows.length * 8);
      const images = new Map<Mesh, Promise<GPUTextureView>>();
      for (const [n, f] of L.flows.entries()) {
        const { o, mesh: m, alone } = f;
        if (!images.has(m)) images.set(m, this.image(m.image));
        const b = flowMesh(m, o, n * 2, alone ? 0.4 : 1, trim(f)), v = new Store(d, b.verts.byteLength, 0x28), i = new Store(d, b.idx.byteLength, 0x18);
        v.put(b.verts, b.verts.length); i.put(b.idx, b.idx.length);
        this.flows.push({ b, v: v.buf, i: i.buf, group: this.group({ ...k }, this.none, [{ buffer: colors.buf }, await images.get(m)!, this.edge]), on: false, pipe: k.pipe, reach: Infinity, alone });
      }
    }
    if (L.arcs.length) {
      const k = await kit('spray.arcs', ARCS, common, { over: true, depth: true, verts: [3, 3] }), group = this.group(k, this.none, []);
      for (const b of L.arcs) {
        const v = new Store(d, b.verts.byteLength, 0x28), i = new Store(d, b.idx.byteLength, 0x18);
        v.put(b.verts, b.verts.length); i.put(b.idx, b.idx.length);
        this.flows.push({ b, v: v.buf, i: i.buf, group, on: false, pipe: k.pipe, reach: b.reach, alone: true });
      }
    }
    const B = L.basins;
    if (B?.total) {
      const a = d.createTexture({ label: 'spray.basins', size: [ATLAS_W, B.height], format: 'rgba16float', usage: 0x06 });
      d.queue.writeTexture({ texture: a }, B.atlas, { bytesPerRow: ATLAS_W * 8 }, [ATLAS_W, B.height]);
      this.atlas = a.createView();
      this.bv = new Store(d, B.verts.byteLength, 0x28); this.bi = new Store(d, B.idx.byteLength, 0x18);
      this.basin = await kit('spray.basins', basinCode(L.steps, L.rich, B.marks), [...common, tex(5), tex(6), smp(7), tex(8), tex(9)], { depth: true, mask: 0x7, verts: [3, 4, 4, 4] });
    }
  }

  private async image(b64: string) {
    const im = await createImageBitmap(new Blob([bytes(b64)], { type: 'image/webp' }), { colorSpaceConversion: 'none' });
    const g = new OffscreenCanvas(im.width, im.height).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(im, 0, 0); im.close();
    const { width: w, height: h } = g.canvas, chain = mips(g.getImageData(0, 0, w, h).data, w, h);
    const t = this.dev.createTexture({ label: 'spray.flow', size: [w, h], format: 'rgba8unorm-srgb', mipLevelCount: chain.length, usage: 0x06 });
    chain.forEach((l, mipLevel) => this.dev.queue.writeTexture({ texture: t, mipLevel }, l.px, { bytesPerRow: l.w * 4 }, [l.w, l.h]));
    return t.createView();
  }

  get alone() { let n = 0; for (const f of this.flows) if (f.on && f.alone) n++; return n; }

  models(reach: number) {
    const { x, z } = this.eye;
    let any = false;
    for (const f of this.flows) any = (f.on = Math.hypot(f.b.x - x, f.b.z - z) < Math.min(reach, f.reach) && this.sees(f.b.x, f.b.y, f.b.z, f.b.r)) || any;
    const B = this.later.basins;
    if (this.basin && B) {
      if (B.view(x, z, this.sees)) this.stirred = true;
      any ||= B.count > 0;
    }
    return any;
  }

  aim(h: Any) {
    const e = this.app.frame.eye;
    this.eye.set(e[0], e[1], e[2]);
    this.vp.multiplyMatrices(this.proj.fromArray(h.proj), this.view.fromArray(h.view)).multiply(this.m.makeTranslation(e[0], e[1], e[2]));
    this.frustum.setFromProjectionMatrix(this.vp, THREE.WebGPUCoordinateSystem);
  }
  readonly sees = (x: number, y: number, z: number, r: number) => {
    this.ball.center.set(x - this.eye.x, y - this.eye.y, z - this.eye.z); this.ball.radius = r;
    return this.frustum.intersectsSphere(this.ball);
  };

  private group(k: Kit, depth: GPUTextureView, more: Any[]) {
    return (k.group ??= this.dev.createBindGroup({ layout: k.layout, entries: [{ buffer: this.ubuf }, this.tile, this.csm, this.cmp, depth, ...more].map((resource, binding) => ({ binding, resource })) }));
  }

  private cover(x: number, y: number, z: number, r: number) {
    const B = this.box;
    for (let i = 0; i < 4; i++) {
      const v = this.v4.set(x + (i & 1 ? r : -r), y, z + (i & 2 ? r : -r), 1).applyMatrix4(this.vp);
      if (v.w < 0.1) { B[0] = B[1] = -1; B[2] = B[3] = 1; return; }
      const a = v.x / v.w, b = v.y / v.w;
      B[0] = Math.min(B[0], a); B[1] = Math.min(B[1], b); B[2] = Math.max(B[2], a); B[3] = Math.max(B[3], b);
    }
  }

  private fill(h: Any, A: Air) {
    const U = this.U, X = this.X, E = this.eye, f = h.view, link = this.app.envlink, M = link?.active ? link.movers : null;
    const row = (i: number, a: number, b: number, c: number, d: number) => { U[i * 4] = a; U[i * 4 + 1] = b; U[i * 4 + 2] = c; U[i * 4 + 3] = d; };
    this.vp.toArray(U, 0); this.m.copy(this.vp).invert().toArray(U, 16);
    row(8, E.x, E.y, E.z, A.time % 3600);
    row(9, h.width, h.height, 1 / h.width, 1 / h.height);
    row(10, f[0], f[4], f[8], 2 / (h.proj[5] * h.height));
    row(11, f[1], f[5], f[9], A.reach);
    row(12, A.windX, 0, A.windZ, Math.min(1, Math.max(0, num(M?.shadow, 1))));
    const S = X.U, l = X.AT.light, a = X.AT.amb, sun = X.L.sun, nc = S[l + 3] < 0.5 ? 0 : this.cascades;
    row(13, sun[0], sun[1], sun[2], nc);
    for (let i = 0; i < nc * 16; i++) U[AT_CSM + i] = S[X.csm.at + i];

    let n = 0;
    const add = (q: Any) => {
      if (n >= LAMPS || !q?.pos || !q.color) return;
      const o = AT_LAMP + n++ * 12;
      U[o] = q.pos[0] - E.x; U[o + 1] = q.pos[1] - E.y; U[o + 2] = q.pos[2] - E.z; U[o + 3] = Math.max(0.1, num(q.range, 10));
      U[o + 4] = q.color[0]; U[o + 5] = q.color[1]; U[o + 6] = q.color[2]; U[o + 7] = num(q.decay, 2);
      U[o + 8] = q.dir?.[0] ?? 0; U[o + 9] = q.dir?.[1] ?? -1; U[o + 10] = q.dir?.[2] ?? 0; U[o + 11] = num(q.cone, -1);
    };
    if (M) {
      for (const q of M.lamps ?? []) add(q);
      for (let i = 0; i < link.lamps.count && n < LAMPS; i++) add(link.lamps.list[i]);
    }
    row(14, S[l], S[l + 1], S[l + 2], n);
    row(15, S[a], S[a + 1], S[a + 2], this.gbuf && h.gbuf?.[0] ? 1 : 0);
    const fog = M?.fog ?? X.L.fog;
    row(16, fog[0], fog[1], fog[2], num(M?.fogDensity, 0.00015));

    const now = level(lum(S, l), lum(S, a), sun[1]), k = 1.25 * this.gain * this.tune.vapour * Math.pow(now / Math.max(this.home, 1e-4), 1.2);
    const tint = Math.max(lum(S, a) + lum(S, l) * 0.1, 1e-5), hue = (c: number) => 1 + 0.35 * ((S[a + c] + S[l + c] * 0.1) / tint - 1);
    row(18, k * hue(0), k * hue(1), k * 1.016 * hue(2), this.tune.light);

    const B = this.box; B[0] = B[1] = 1; B[2] = B[3] = -1;
    let r = 0;
    for (const w of A.rings) {
      if (!w.on || r >= RINGS) continue;
      const x = w.x - E.x, y = w.y - E.y, z = w.z - E.z, o = AT_RING + r++ * 4;
      U[o] = x; U[o + 1] = z; U[o + 2] = w.age; U[o + 3] = y;
      const q = AT_RUN + (r - 1) * 4;
      U[q] = w.dx; U[q + 1] = w.dz; U[q + 2] = w.span; U[q + 3] = w.force;
      const R = w.age * 0.95 + 1.5;
      this.cover(x, y, z, R);
      if (w.span) this.cover(x + w.dx, y, z + w.dz, R);
    }
    for (let i = 0; i < A.nJets; i++) {
      const J = A.jets, j = i * JET, x = J[j] - E.x, y = J[j + 1] - E.y, z = J[j + 2] - E.z, o = AT_JET + i * 4;
      U[o] = x; U[o + 1] = z; U[o + 2] = J[j + 3]; U[o + 3] = y; U[AT_REACH + i * 4] = J[j + 4];
      this.cover(x, y, z, J[j + 4] * 6);
    }
    if (this.later.trail && A.rain > 0.01 && !Number.isNaN(A.pond)) this.cover(0, A.pond - E.y, 0, RAIN_REACH);
    row(17, r, A.nJets, this.tune.rings, this.tune.spray);
    row(20, A.rain, Number.isNaN(A.pond) ? 1e9 : A.pond - E.y, A.runs ? 1 : 0, this.tune.bend);
    row(21, f[2], f[6], f[10], Math.min(1.8, Math.max(0.4, 0.35 + Math.hypot(A.windX, A.windZ) / 5)));
    row(22, A.sunY, this.surface.look[A.kind] ?? 0, A.kind, this.surface.screen ? 2 : this.surface.moves ? 1 : 0);
    row(19, Math.max(-1, B[0]), Math.max(-1, B[1]), Math.min(1, B[2]), Math.min(1, B[3]));
    this.dev.queue.writeBuffer(this.ubuf, 0, U);
    return U[78] > U[76] && U[79] > U[77];
  }

  private keep(h: Any) {
    const W = h.width, H = h.height, d = this.dev;
    this.idle = 0;
    if (!this.held || this.held.w !== W || this.held.h !== H) {
      this.held?.t.destroy();
      const t = d.createTexture({ label: 'spray.held', size: [W, H], format: HDR, usage: 0x14 });
      this.held = { w: W, h: H, t, v: t.createView() };
      this.wake.group = undefined;
      if (this.basin) this.basin.group = undefined;
    }
    let g = this.copies.get(h.color);
    if (!g) this.copies.set(h.color, (g = d.createBindGroup({ layout: this.copy.layout, entries: [{ binding: 0, resource: h.color }] })));
    (this.flat.colorAttachments as GPURenderPassColorAttachment[])[0].view = this.held.v;
    const p = h.enc.beginRenderPass(this.flat);
    p.setPipeline(this.copy.pipe); p.setBindGroup(0, g); p.draw(3); p.end();
    this.stats.copies++;
  }

  private ripples(h: Any) {
    (this.flat.colorAttachments as GPURenderPassColorAttachment[])[0].view = h.color;
    const p = h.enc.beginRenderPass(this.flat), more: Any[] = [this.held!.v, this.tex.noise, this.edge, (this.gbuf && h.gbuf?.[0]) || this.blank, this.tex.waves];
    p.setPipeline(this.wake.pipe);
    p.setBindGroup(0, this.group(this.wake, h.depth, more));
    p.draw(4); p.end();
  }

  private over(h: Any): GPURenderPassEncoder {
    (this.desc.colorAttachments as GPURenderPassColorAttachment[])[0].view = h.color;
    this.desc.depthStencilAttachment!.view = h.depth;
    return h.enc.beginRenderPass(this.desc);
  }

  rest() {
    if (!this.held || ++this.idle < 600) return;
    this.held.t.destroy(); this.held = null; this.wake.group = undefined;
    if (this.basin) this.basin.group = undefined;
  }

  below(h: Any, A: Air, F: Fountains, moved: boolean, V: Plumes, drifted: boolean) {
    if (moved && this.pieces.put(F.data, F.count * STRIDE)) this.spray.group = undefined;
    if (drifted && this.puffs.put(V.data, V.count * PUFF)) this.vapour.group = undefined;
    if (this.forDepth !== h.depth) {
      this.forDepth = h.depth; this.copies.clear();
      this.spray.group = this.vapour.group = this.wake.group = undefined;
      if (this.basin) this.basin.group = undefined;
    }
    const B = this.basin && this.later.basins!.count ? this.later.basins! : null, wake = this.fill(h, A);
    this.filled = true;
    if (B && this.stirred) { this.stirred = false; this.bv!.put(B.verts, B.used); this.bi!.put(B.idx, B.count); }
    if (wake || B) this.keep(h); else this.rest();
    if (wake) this.ripples(h);
    if (B) {
      const p = this.over(h);
      p.setPipeline(this.basin!.pipe);
      p.setBindGroup(0, this.group(this.basin!, h.depth, [this.held!.v, this.tex.noise, this.edge, this.tex.ripples, this.atlas]));
      p.setVertexBuffer(0, this.bv!.buf); p.setIndexBuffer(this.bi!.buf, 'uint32'); p.drawIndexed(B.count);
      p.end();
    }
  }

  above(h: Any, F: Fountains, V: Plumes) {
    if (!this.filled) return;
    this.filled = false;
    const flowing = this.flows.some((f) => f.on);
    if (F.count || V.count || flowing) {
      const p = this.over(h);
      if (V.count) { p.setPipeline(this.vapour.pipe); p.setBindGroup(0, this.group(this.vapour, h.depth, [{ buffer: this.puffs.buf }, this.tex.puff, this.edge])); p.draw(4, V.count); }
      for (const f of this.flows) if (f.on) {
        p.setPipeline(f.pipe); p.setBindGroup(0, f.group);
        p.setVertexBuffer(0, f.v); p.setIndexBuffer(f.i, 'uint32'); p.drawIndexed(f.b.idx.length);
      }
      if (F.count) { p.setPipeline(this.spray.pipe); p.setBindGroup(0, this.group(this.spray, h.depth, [{ buffer: this.pieces.buf }, this.tex.spray])); p.draw((SEGMENTS + 1) * 2, F.count); }
      p.end();
    }
    this.stats.frames++;
  }
}
export { JETS };
