
import type * as THREE from 'three/webgpu';
import { uploadsOwed, uploadsSettled } from '../../../core/held-uploads.ts';
import { compressStats, shapeOf, type Encoder } from '../../../core/slim/compress.ts';
import { FAITHFUL, GpuEncoder, bytesOf, type Shape } from '../../../core/slim/compress-gpu.ts';
import { blocks, isBlocks, moved } from '../../../core/slim/compress-share.ts';
import { Judge, type Shown } from './mem-inside-judge.ts';


type Any = any;

export const insideStats = { held: 0, saved: 0, done: 0, refused: 0, restored: 0, failed: 0, waiting: 0, worst: 99 };

interface Offer {
  how: Shown;
  fixed: boolean;
  refused?: boolean;
}
interface Held { t: Any; data: Any; raw: Any; shape: Shape; offer: Offer; packed: Any; saved: number; gone: boolean }
interface Tools { encoder: Encoder; judge: Pick<Judge, 'judge'> }

const USE = { mask: 7, apart: Infinity, covered: false };
const wait = (ms: number) => new Promise<void>((ok) => { const t = setTimeout(ok, ms); (t as { unref?(): void }).unref?.(); });

const offers = new WeakMap<object, Offer>();
let host: Packer | null = null;

export function packInside(renderer: unknown, make?: (device: Any) => Promise<Tools>): boolean {
  if (host) return host.r === renderer;
  const r = renderer as Any, be = r?.backend, u = be?.textureUtils, B = be?.bindingUtils;
  if (!be?.isWebGPUBackend || !be.device?.features?.has?.('texture-compression-bc') || !r._textures?.has) return false;
  if ([u?.updateTexture, u?.generateMipmaps, u?.destroyTexture, B?.createBindGroup].some((f) => typeof f !== 'function')) return false;
  host = new Packer(r, make);
  return true;
}

export function offerInside(t: THREE.Texture, how: Shown, fixed: boolean) {
  if (!host) return;
  const was = offers.get(t.source);
  if (was && fixed && 'gains' in was.how && 'gains' in how) {
    const all = [...was.how.gains, ...how.gains].sort((a, b) => a - b);
    if (all[0] >= was.how.gains[0] && all[all.length - 1] <= was.how.gains[was.how.gains.length - 1]) { host.notice(t); return; }
    was.how = { gains: [all[0], ...was.how.gains.slice(1, -1), all[all.length - 1]] };
    host.notice(t);
    return;
  }
  offers.set(t.source, { how, fixed });
  host.notice(t);
}

export const insideSettled = () => host?.settle() ?? Promise.resolve();

class Packer {
  readonly r: Any;
  private be: Any; private dev: Any;
  private live = new Map<Any, Held>();
  private queue: Held[] = [];
  private tools: Promise<Tools> | null = null;
  private make: ((device: Any) => Promise<Tools>) | undefined;
  private running: Promise<void> | null = null;
  private hurried = false;
  private off = false;

  constructor(r: Any, make?: (device: Any) => Promise<Tools>) {
    this.r = r; this.be = r.backend; this.dev = this.be.device; this.make = make;
    const u = this.be.textureUtils;
    const up = u.updateTexture, mips = u.generateMipmaps, down = u.destroyTexture;
    u.updateTexture = (t: Any, o: Any) => {
      const h = this.live.size ? this.live.get(t) : undefined;
      if (h) {
        if (h.offer.fixed) { if (h.packed) { h.data.version = t.version; return; } }
        else this.undo(h);
      }
      up.call(u, t, o);
      if (!this.live.has(t) && offers.has(t.source)) this.notice(t);
    };
    u.generateMipmaps = (t: Any, e?: Any) => { if (this.live.size && this.live.get(t)?.packed) return; return mips.call(u, t, e); };
    u.destroyTexture = (t: Any, spare?: boolean) => {
      const h = this.live.size ? this.live.get(t) : undefined;
      if (h) this.forget(h);
      return down.call(u, t, spare);
    };
  }

  notice(t: Any) {
    const offer = offers.get(t.source);
    if (this.off || !offer || offer.refused || this.live.has(t) || !this.be.has(t)) return;
    const data = this.be.get(t), shape = data.texture && data.version > 0 && !isBlocks(data.texture) && shapeOf(t, data.textureDescriptorGPU);
    if (!shape || !shape.srgb || shape.layers !== 1) return;
    const h: Held = { t, data, raw: data.texture, shape, offer, packed: null, saved: 0, gone: false };
    this.live.set(t, h);
    this.queue.push(h);
    insideStats.waiting = this.queue.length;
    this.pump();
  }

  async settle() {
    this.hurried = true;
    try { while (this.running) await this.running; } finally { this.hurried = false; }
  }

  private pump() {
    if (this.running || this.off || !this.queue.length) return;
    this.running = this.drain().catch((err) => {
      this.off = true; insideStats.failed++;
      console.warn('[interiors] compression off:', err);
      for (const h of this.queue.splice(0)) this.forget(h);
      insideStats.waiting = 0;
    }).finally(() => { this.running = null; this.pump(); });
  }

  private open() {
    return (this.tools ??= this.make ? this.make(this.dev) : Promise.all([GpuEncoder.open(this.dev), Judge.open(this.dev)]).then(([encoder, judge]) => ({ encoder, judge })));
  }

  private async drain() {
    await wait(0);
    while (this.queue.length) {
      if (!this.make) {
        for (let n = 0; !compressStats.on || (compressStats.waiting && n < 20 && !this.hurried); n++) {
          if (compressStats.failed) throw new Error('compression is off');
          await wait(250);
        }
      }
      if (uploadsOwed()) await uploadsSettled();
      const h = this.queue.shift()!;
      insideStats.waiting = this.queue.length;
      if (!h.gone) await this.pack(h);
    }
  }

  private async guarded<T>(f: () => T | Promise<T>): Promise<T> {
    const d = this.dev;
    d.pushErrorScope('validation'); d.pushErrorScope('out-of-memory');
    let out: T | Promise<T>;
    try { out = f(); } catch (err) { void d.popErrorScope(); void d.popErrorScope(); throw err; }
    const checks = [d.popErrorScope(), d.popErrorScope()];
    const got = await out;
    const bad = (await Promise.all(checks)).find(Boolean);
    if (bad) throw new Error(bad.message);
    return got;
  }

  private async pack(h: Held) {
    try {
      const { encoder, judge } = await this.open();
      if (h.gone) return;
      const errors: Promise<Any>[] = [];
      const guard = (f: () => void) => {
        this.dev.pushErrorScope('validation'); this.dev.pushErrorScope('out-of-memory');
        try { f(); } finally { errors.push(this.dev.popErrorScope(), this.dev.popErrorScope()); }
      };
      const got = await encoder.encode(h.raw, h.shape, USE, { hurried: () => this.hurried, guard, pause: async () => !h.gone }, h.t.name || 'inside');
      const bad = (await Promise.all(errors)).find(Boolean);
      if (bad) { got?.texture.destroy(); throw new Error(bad.message); }
      if (!got) { this.forget(h); return; }
      let db = 0;
      try {
        if (!h.gone && h.data.texture === h.raw) db = await this.guarded(() => judge.judge(h.raw, got.texture, h.shape.width, h.shape.height, h.offer.how, async () => { if (!this.hurried) await wait(8); return !h.gone; }));
      } catch (err) {
        got.texture.destroy();
        if (h.gone) return;
        throw err;
      }
      if (h.gone) { got.texture.destroy(); return; }
      if (h.data.texture !== h.raw) { got.texture.destroy(); this.forget(h); return; }
      if (!(db >= FAITHFUL)) {
        got.texture.destroy();
        h.offer.refused = true; insideStats.refused++;
        this.forget(h);
        return;
      }
      insideStats.worst = Math.min(insideStats.worst, db);
      h.packed = got.texture;
      blocks.set(h.packed, { shape: h.shape, offer: { mask: 7, fixed: h.offer.fixed } });
      this.swap(h, h.raw, h.packed);
      h.saved = bytesOf(h.shape, false) - bytesOf(h.shape, true);
      this.count(h, -h.saved);
      insideStats.held++; insideStats.done++; insideStats.saved += h.saved;
    } catch (err) { if (!h.packed) this.forget(h); throw err; }
  }

  private count(h: Held, delta: number) {
    const info = this.r.info, m = info?.memoryMap?.get(h.t);
    if (!m) return;
    m.size += delta; info.memory.total += delta; info.memory.texturesSize += delta;
  }

  private swap(h: Held, from: Any, to: Any) {
    const { data, t } = h, be = this.be, B = be.bindingUtils, maps = this.r._textures;
    data.texture = to;
    moved(t, from, to);
    for (const k in data) if (k.startsWith('view-')) data[k] = undefined;
    for (const g of ((maps.has(t) && maps.get(t).bindGroups) || []) as Iterable<Any>) {
      const d = be.has(g) ? be.get(g) : null;
      if (!d) continue;
      d.groups = undefined; d.versions = undefined;
      const list: Any[] = g.bindings;
      if (!d.layout || !list.some((b) => b.isSampledTexture && b.texture === t)) continue;
      if (list.every((b) => !b.isSampledTexture || (b.texture && be.has(b.texture) && (be.get(b.texture).texture || be.get(b.texture).externalTexture)))) d.group = B.createBindGroup(g, d.layout.layoutGPU);
    }
    from.destroy();
  }

  private forget(h: Held) {
    h.gone = true;
    if (this.live.get(h.t) === h) this.live.delete(h.t);
    if (h.packed) { insideStats.held--; insideStats.saved -= h.saved; h.packed = null; }
  }

  private undo(h: Held) {
    if (h.packed) {
      insideStats.restored++;
      this.swap(h, h.packed, this.dev.createTexture(h.data.textureDescriptorGPU));
      this.count(h, h.saved);
    }
    this.forget(h);
  }
}
