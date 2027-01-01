
import * as THREE from 'three/webgpu';
import { uploadsOwed } from '../../../core/held-uploads.ts';
import { compressStats, shapeOf } from '../../../core/slim/compress.ts';
import { isBlocks } from '../../../core/slim/compress-share.ts';


type Any = any;

export const PER_FRAME = 4 << 20;
export const IN_FLIGHT = 16 << 20;
const BACKLOG = 4;
const PATIENCE = 8;
const SETTLE = 0.5;
const FRESH = 1;

export interface EarlyImage { source: THREE.Texture['source']; textures: THREE.Texture[]; size: { width: number; height: number } }
export interface EarlyLevel<I extends EarlyImage = EarlyImage> { images: I[]; state: string; wanted: number }
interface Owner<I extends EarlyImage> { upload(t: THREE.Texture): boolean; letGo(i: I): void }
interface Entry<I extends EarlyImage> { l: EarlyLevel<I>; since: number; next: number; always: boolean }

const bytesOf = (i: EarlyImage) => i.size.width * i.size.height * 4;

export class EarlySkins<I extends EarlyImage> {
  readonly stats = { sent: 0, bytes: 0, freed: 0, plain: 0 };
  private r: Any;
  private owner: Owner<I>;
  private queue = new Map<EarlyLevel<I>, Entry<I>>();
  private done = new WeakSet<EarlyLevel<I>>();
  private stored = new Set<I>();
  private flying = new Map<I, number>();
  private flyingBytes = 0;
  private unfit = new WeakSet<I>();

  private constructor(r: Any, owner: Owner<I>) { this.r = r; this.owner = owner; }

  static open<I extends EarlyImage>(r: Any, owner: Owner<I>): EarlySkins<I> | null {
    const be = r?.backend;
    return typeof be?.has === 'function' && typeof be.get === 'function' ? new EarlySkins(r, owner) : null;
  }

  offer(l: EarlyLevel<I>, now: number, always = false) {
    if (!this.queue.has(l) && !this.done.has(l)) this.queue.set(l, { l, since: now, next: 0, always });
  }

  step(now: number) {
    if (this.flying.size) this.land(now);
    if (!this.queue.size || !compressStats.on || compressStats.waiting > BACKLOG || uploadsOwed()) return;
    let spent = 0;
    for (const e of this.queue.values()) {
      const { l } = e;
      if (l.state !== 'ready') { this.queue.delete(l); continue; }
      if (now < e.since) e.since = now;
      if (now - e.since < SETTLE || (!e.always && now - l.wanted > FRESH)) continue;
      while (e.next < l.images.length) {
        const i = l.images[e.next];
        if (!this.fits(i)) { e.next++; continue; }
        const n = bytesOf(i);
        if ((spent && spent + n > PER_FRAME) || (this.flyingBytes && this.flyingBytes + n > IN_FLIGHT)) return;
        e.next++;
        if (this.store(i, now, n)) spent += n;
      }
      this.queue.delete(l); this.done.add(l);
    }
  }

  forget(l: EarlyLevel<I>) {
    this.queue.delete(l);
    for (const i of l.images) { this.stored.delete(i); this.landed(i); }
  }

  bound(l: EarlyLevel<I>) {
    if (!this.stored.size) return false;
    const T = this.r._textures;
    return l.images.some((i) => this.stored.has(i) && i.textures.some((t) => T.has(t) && T.get(t).bindGroups?.size > 0));
  }

  free(l: EarlyLevel<I>) {
    this.queue.delete(l); this.done.delete(l);
    for (const i of l.images) {
      if (!this.stored.delete(i)) continue;
      this.landed(i);
      for (const t of i.textures) t.dispose();
      this.stats.freed++;
    }
  }

  private fits(i: I) {
    if (i.textures.length !== 1 || i.source.data === i.size || this.unfit.has(i) || this.stored.has(i)) return false;
    const t = i.textures[0];
    if (t.version === 0 || t.type !== THREE.UnsignedByteType || t.format !== THREE.RGBAFormat || t.onUpdate || this.r._textures.has(t)) return false;
    return !!shapeOf(t, { dimension: '2d', format: 'rgba8unorm', size: i.size });
  }

  private store(i: I, now: number, n: number) {
    const t = i.textures[0];
    if (!this.owner.upload(t)) { this.unfit.add(i); return false; }
    const be = this.r.backend, d = be.has(t) ? be.get(t) : null;
    if (!d?.texture || !shapeOf(t, d.textureDescriptorGPU)) {
      this.unfit.add(i);
      t.dispose();
      return false;
    }
    this.owner.letGo(i);
    this.stored.add(i);
    this.flying.set(i, now); this.flyingBytes += n;
    this.stats.sent++; this.stats.bytes += n;
    return true;
  }

  private land(now: number) {
    const be = this.r.backend;
    for (const [i, at] of this.flying) {
      const t = i.textures[0], g = be.has(t) ? be.get(t).texture : null;
      if (g && isBlocks(g)) { this.landed(i); continue; }
      if (g && compressStats.on && (now - at < PATIENCE || compressStats.waiting > 0) && now >= at) continue;
      this.unfit.add(i); this.stats.plain++;
      this.landed(i);
    }
  }

  private landed(i: I) { if (this.flying.delete(i)) this.flyingBytes -= bytesOf(i); }
}
