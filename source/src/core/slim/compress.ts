import type * as THREE from 'three/webgpu';
import { blocks, cloneBlocks, link, moved } from './compress-share.ts';
import { FAITHFUL, GpuEncoder, bytesOf, type Encoded, type Pace, type Shape, type Use } from './compress-gpu.ts';

import { halving, storedBytes, type Halving } from '../hillclimb/mem/half.ts';
import { Lanes } from './kernel-pace.ts';


type Any = any;

export interface Offer {
  mask?: number;
  apart?: number;
  covered?: boolean;
  fixed?: boolean;
  split?: (got: Encoded, from: { raw: Any; shape: Shape; device: Any; renderer: Any }) => Promise<Split | null>;
}

export interface Split extends Encoded { saved: number; place(put: (t: THREE.Texture, to: Any) => void): void; drop(): void }

export interface Encoder { encode(src: Any, s: Shape, use: Use, pace?: Pace, label?: string): Promise<Encoded | null>; budget?: { gpuMs: number } }

interface Held {
  t: Any; data: Any; raw: Any; shape: Shape; offer: Offer;
  groups: Set<Any>;
  late: boolean;
  packed: Any; gone: boolean; saved: number;
}

const LEAST = 256 * 256;

export const compressStats = { on: false, held: 0, saved: 0, done: 0, refused: 0, restored: 0, failed: 0, texels: 0, cpuMs: 0, waiting: 0, worst: 99, gpuMs: 0 };

const offers = new WeakMap<object, Offer>();
const refused = new WeakMap<object, number>();
let host: Compressor | null = null;

export function compressOnGpu(source: object, offer: Offer = {}) {
  if (!host) return;
  const was = offers.get(source);
  offers.set(source, was ? { ...was, ...offer, mask: (was.mask ?? 15) | (offer.mask ?? 15) } : offer);
}
export function compressTexture(t: THREE.Texture, offer: Offer = {}) {
  if (!host) return;
  compressOnGpu(t.source, offer);
  host.notice(t, true);
}

export const compressing = () => host !== null;

export const compressor = () => host;

export function shapeOf(t: Any, desc: Any): Shape | null {
  if (!desc || desc.dimension !== '2d' || (desc.sampleCount ?? 1) !== 1 || (desc.format !== 'rgba8unorm' && desc.format !== 'rgba8unorm-srgb')) return null;
  if (t.isCubeTexture || t.isRenderTargetTexture || t.isFramebufferTexture || t.isStorageTexture || t.isVideoTexture || t.isCompressedTexture || t.isExternalTexture || t.isHTMLTexture || t.images) return null;
  const { width, height, depthOrArrayLayers: layers = 1 } = desc.size;
  if ((width | height) & 3 || width * height * layers < LEAST || layers > 256) return null;
  return { width, height, layers, levels: desc.mipLevelCount ?? 1, srgb: desc.format !== 'rgba8unorm' };
}

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

export class Compressor {
  private r: Any; private be: Any; private dev: Any;
  private live = new Map<Any, Held>();
  private all = new Set<Any>();
  private queue: Held[] = [];
  private encoder: Halving | null = null;
  private running: Promise<void> | null = null;
  private lanes = new Lanes();
  private hurried = false;
  private errors: Promise<Any>[] = [];
  private open: Promise<Encoder>;
  private held: Promise<void> | null = null;

  constructor(r: Any, open: Promise<Encoder>) {
    this.r = r; this.be = r.backend; this.dev = this.be.device; this.open = open;
    const be = this.be, u = be.textureUtils, B = be.bindingUtils;
    const up = u.updateTexture, mips = u.generateMipmaps, down = u.destroyTexture, bind = B.createBindings, unbind = B.deleteBindGroupData, copy = be.copyTextureToTexture;
    u.updateTexture = (t: Any, o: Any) => {
      const h = this.live.size ? this.live.get(t) : undefined;
      if (h) {
        if (h.offer.fixed) { if (h.packed) { h.data.version = t.version; return; } }
        else this.undo(h);
      }
      up.call(u, t, o);
      if (!h && offers.has(t.source)) this.notice(t);
    };
    u.generateMipmaps = (t: Any, e?: Any) => { if (this.live.size && this.live.get(t)?.packed) return; return mips.call(u, t, e); };
    u.destroyTexture = (t: Any, spare?: boolean) => {
      const h = this.live.size ? this.live.get(t) : undefined;
      if (h) this.forget(h);
      return down.call(u, t, spare);
    };
    be.copyTextureToTexture = (s: Any, t: Any, ...rest: Any[]) => {
      for (const x of [s, t]) { const h = this.live.get(x); if (h) this.undo(h); offers.delete(x.source); }
      return copy.call(be, s, t, ...rest);
    };
    B.createBindings = (g: Any, ...rest: Any[]) => {
      const out = bind.call(B, g, ...rest), list: Any[] = g.bindings;
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        if (b.isSampledTexture !== true) continue;
        this.all.add(g);
        if (!this.live.size) break;
        const h = this.live.get(b.texture);
        if (h) { if (h.groups.size > 64 && !(h.groups.size & 63)) this.prune(h); h.groups.add(g); }
      }
      return out;
    };
    B.deleteBindGroupData = (g: Any) => { this.all.delete(g); return unbind.call(B, g); };
    open.then((e) => { this.encoder = halving(e, this.dev); compressStats.on = true; this.pump(); }, (err) => this.stop(err));
  }

  notice(t: Any, late = false) {
    const offer = offers.get(t.source);
    if (!offer || this.live.has(t) || !this.be.has(t)) return;
    const data = this.be.get(t), shape = data.texture && data.version > 0 && shapeOf(t, data.textureDescriptorGPU);
    if (!shape || refused.get(t.source) === shape.width * shape.height) return;
    const h: Held = { t, data, raw: data.texture, shape, offer, groups: new Set(), late, packed: null, gone: false, saved: 0 };
    this.live.set(t, h);
    this.queue.push(h);
    compressStats.waiting = this.queue.length;
    this.pump();
  }

  share(from: Any, t: Any) {
    const data = this.be.get(t), { shape, offer } = blocks.get(from)!;
    if (data.version > 0) { data.version = t.version; return data.texture; }
    const mine = shapeOf(t, data.textureDescriptorGPU);
    if (!mine || mine.srgb !== shape.srgb || mine.levels !== shape.levels || mine.width !== shape.width || mine.height !== shape.height) return null;
    const h: Held = { t, data, raw: data.texture, shape, offer, groups: new Set(), late: false, packed: null, gone: false, saved: bytesOf(shape, false) - storedBytes(shape, from) };
    this.live.set(t, h);
    data.version = t.version;
    this.guard(() => this.swap(h, h.raw, (h.packed = cloneBlocks(this.dev, from, shape, t.name || ''))));
    compressStats.held++; compressStats.done++; compressStats.saved += h.saved;
    queueMicrotask(() => { if (!h.gone) this.count(h, -h.saved); });
    return h.packed;
  }

  shared() { return { r: this.r, ready: (this.held ?? Promise.resolve()).then(() => this.open).then(() => true, () => false), groups: this.all as ReadonlySet<Any> }; }

  hold(after: Promise<unknown>) {
    this.held = this.open.then(() => { compressStats.on = false; }, () => {}).then(() => after).then(() => {
      this.held = null;
      if (this.encoder) { compressStats.on = true; this.pump(); }
    });
  }

  async ahead(t: THREE.Texture) {
    await this.open.catch(() => {});
    const h = this.live.get(t), i = h ? this.queue.indexOf(h) : -1;
    if (!h || i < 0 || !this.held || !this.encoder) return;
    this.queue.splice(i, 1); compressStats.waiting = this.queue.length;
    if (h.late) this.guard(() => this.find(h), false);
    let job: Promise<void> | undefined;
    await this.lanes.start(bytesOf(h.shape, true), () => (job = this.pack(h).catch((err) => this.stop(err)))).catch((err) => this.stop(err));
    await job;
  }

  async settle() {
    await (this.held ?? this.open).catch(() => {});
    this.hurried = true;
    try { while (this.running) await this.running; } finally { this.hurried = false; }
  }

  private find(h: Held) {
    const late = new Map<Any, Held>([[h.t, h]]);
    for (const o of this.queue) if (o.late && !o.gone) late.set(o.t, o);
    for (const g of this.all) {
      const cached = this.be.get(g).groups !== undefined;
      for (const b of g.bindings) if (b.isSampledTexture === true) late.get(b.texture)?.groups.add(g);
      if (cached) for (const o of late.values()) o.groups.add(g);
    }
    for (const o of late.values()) o.late = false;
  }

  private prune(h: Held) { for (const g of h.groups) if (!this.all.has(g)) h.groups.delete(g); }

  private stop(err: unknown) {
    compressStats.failed++; compressStats.on = false;
    console.warn('[compress] off:', err);
    this.encoder = null;
    if (host === this) host = null;
    for (const h of [...this.live.values()]) if (!h.packed) this.forget(h);
    this.queue.length = 0;
    compressStats.waiting = 0;
  }

  private pump() {
    if (this.running || !this.encoder || this.held || !this.queue.length) return;
    this.running = this.drain().catch((err) => this.stop(err)).finally(() => { this.running = null; this.pump(); });
  }

  private async drain() {
    await wait(0);
    while (this.queue.length && this.encoder) {
      const h = this.queue.shift()!;
      compressStats.waiting = this.queue.length;
      if (h.gone) continue;
      if (h.late) this.guard(() => this.find(h), false);
      await this.lanes.start(bytesOf(h.shape, true), () => this.pack(h));
    }
    await this.lanes.idle();
  }

  private guard(f: () => void, scoped = true) {
    const t0 = performance.now(), d = this.dev;
    if (scoped) { d.pushErrorScope('validation'); d.pushErrorScope('out-of-memory'); }
    try { f(); } finally {
      if (scoped) for (let i = 0; i < 2; i++) this.errors.push(d.popErrorScope().catch(() => null));
      compressStats.cpuMs += performance.now() - t0;
    }
  }
  private async check() {
    const bad = (await Promise.all(this.errors.splice(0))).find(Boolean);
    if (bad) throw new Error(bad.message);
  }

  private async pack(h: Held) {
    const { shape, offer } = h, t = h.t;
    const use: Use = { mask: offer.mask ?? 15, apart: offer.apart ?? (shape.srgb ? Infinity : 0), covered: offer.covered ?? false };
    const pace: Pace = { hurried: () => this.hurried, guard: (f) => this.guard(f), pause: async () => !h.gone };
    let got = await this.encoder!.encode(h.raw, shape, use, pace, t.name || '', offer), part: Split | null = null;
    compressStats.gpuMs = this.encoder?.budget?.gpuMs ?? compressStats.gpuMs;
    try { await this.check(); } catch (err) { got?.texture.destroy(); throw err; }
    if (!got) return;
    compressStats.texels += shape.width * shape.height * shape.layers;
    if (offer.split && !h.gone) {
      part = await offer.split(got, { raw: h.raw, shape, device: this.dev, renderer: this.r });
      got = part ?? { texture: null, db: 0 };
    }
    if (h.gone) { if (part) part.drop(); else got.texture.destroy(); return; }
    if (got.db < FAITHFUL) {
      got.texture?.destroy();
      refused.set(t.source, shape.width * shape.height);
      compressStats.refused++;
      this.forget(h);
      return;
    }
    compressStats.worst = Math.min(compressStats.worst, got.db);
    this.guard(() => {
      h.packed = got!.texture;
      part?.place((o, to) => {
        const data = this.be.get(o), k: Held = { ...h, t: o, data, groups: new Set(), packed: null };
        this.find(k);
        this.swap(k, data.texture, to);
      });
      this.swap(h, h.raw, got!.texture);
      h.saved = part?.saved ?? bytesOf(shape, false) - storedBytes(shape, got!.texture);
      this.count(h, -h.saved);
      compressStats.held++; compressStats.done++; compressStats.saved += h.saved;
    });
    await this.check();
  }

  private count(h: Held, delta: number) {
    const info = this.r.info, m = info?.memoryMap?.get(h.t);
    if (!m) return;
    m.size += delta; info.memory.total += delta; info.memory.texturesSize += delta;
  }

  private swap(h: Held, from: Any, to: Any) {
    const { data, t } = h, be = this.be, B = be.bindingUtils;
    data.texture = to;
    if (h.packed === to) blocks.set(to, { shape: h.shape, offer: h.offer });
    moved(t, from, to);
    for (const k in data) if (k.startsWith('view-')) data[k] = undefined;
    for (const g of (this.r._textures.has(t) && this.r._textures.get(t).bindGroups) || []) h.groups.add(g);
    for (const g of h.groups) {
      const d = be.has(g) ? be.get(g) : null;
      if (!d?.layout) { h.groups.delete(g); continue; }
      d.groups = undefined; d.versions = undefined;
      const list: Any[] = g.bindings;
      if (!list.some((b) => b.isSampledTexture && b.texture === t)) { h.groups.delete(g); continue; }
      if (list.every((b) => !b.isSampledTexture || (b.texture && be.has(b.texture) && (be.get(b.texture).texture || be.get(b.texture).externalTexture)))) d.group = B.createBindGroup(g, d.layout.layoutGPU);
    }
    from.destroy();
  }

  private forget(h: Held) {
    h.gone = true;
    this.live.delete(h.t);
    h.groups.clear();
    if (h.packed) { compressStats.held--; compressStats.saved -= h.saved; h.packed = null; }
  }

  private undo(h: Held) {
    offers.delete(h.t.source);
    if (h.packed) {
      compressStats.restored++;
      h.t.clearLayerUpdates?.();
      if (h.data._held) h.data._held.foreign = true;
      this.swap(h, h.packed, this.dev.createTexture(h.data.textureDescriptorGPU));
      this.count(h, h.saved);
    }
    this.forget(h);
  }
}

export function attachCompression(renderer: unknown, after: Promise<unknown> = Promise.resolve(), make: (device: Any) => Promise<Encoder> = GpuEncoder.open): Compressor | null {
  const r = renderer as Any, be = r?.backend, u = be?.textureUtils, B = be?.bindingUtils, dev = be?.device;
  if (!be?.isWebGPUBackend || !dev?.features?.has?.('texture-compression-bc') || !r._textures?.has) return null;
  if ([u?.updateTexture, u?.generateMipmaps, u?.destroyTexture, B?.createBindings, B?.createBindGroup, B?.deleteBindGroupData, be.copyTextureToTexture].some((f) => typeof f !== 'function')) return null;
  host = new Compressor(r, after.then(() => make(dev)));
  link(host, compressTexture);
  return host;
}

export interface Lent {
  device: Any;
  plain(t: THREE.Texture): { raw: Any; shape: Shape } | null;
  encode(src: Any, s: Shape, use: Use, label: string): Promise<Encoded | null>;
  keep(t: THREE.Texture, raw: Any, to: Any, shape: Shape, saved: number, db: number): boolean;
}

export const canLend = () => host !== null;

export async function lend(soon = false): Promise<Lent | null> {
  const c = host;
  if (!c) return null;
  if (!soon) await c['held'];
  const encoder = await c['open'].catch(() => null);
  if (!encoder || host !== c) return null;
  const be = c['be'];
  const pace: Pace = { hurried: () => c['hurried'], guard: (f) => c['guard'](f), pause: async () => host === c };
  return {
    device: c['dev'],
    plain(t) {
      const data = be.has(t) ? be.get(t) : null, shape = data?.texture && !c['live'].has(t) && !blocks.has(data.texture) && shapeOf(t, data.textureDescriptorGPU);
      return shape ? { raw: data.texture, shape } : null;
    },
    async encode(src, s, use, label) {
      const got = await encoder.encode(src, s, use, pace, label);
      try { await c['check'](); } catch (err) { got?.texture.destroy(); throw err; }
      if (got) compressStats.texels += s.width * s.height * s.layers;
      return got;
    },
    keep(t, raw, to, shape, saved, db) {
      const data = be.has(t) ? be.get(t) : null;
      if (!data || data.texture !== raw) return false;
      const h: Held = { t, data, raw, shape, offer: { fixed: true }, groups: new Set(), late: true, packed: to, gone: false, saved };
      c['find'](h);
      c['live'].set(t, h);
      c['guard'](() => { c['swap'](h, raw, to); c['count'](h, -saved); });
      compressStats.worst = Math.min(compressStats.worst, db);
      compressStats.held++; compressStats.done++; compressStats.saved += saved;
      return true;
    },
  };
}
