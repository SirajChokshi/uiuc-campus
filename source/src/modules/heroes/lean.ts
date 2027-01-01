
import * as THREE from 'three/webgpu';
import type { Mip } from '../../core/bc7.ts';
import { sharedEntry } from '../../core/shared-images.ts';
import { stored, type LeanJob } from './lean-encode.ts';
import { noteTrim, surplus, tail, type Sight } from './slim/texpath-mips.ts';
import { canReside, evict, reside } from './resident.ts';
import { Fuse, Health, PATIENCE, bounded, unlink } from './blur/patience.ts';

type Slots = Record<string, unknown>;
interface Use { t: THREE.Texture; mask: number; ok: boolean; at: [Slots, string][] }
interface Held { key: string; edge: number; users: number; made: Promise<THREE.CompressedTexture | null> }
interface Lane { w: Worker; jobs: Map<number, (m: Mip[] | null, retry?: boolean) => void>; fuse: Fuse }

const NONE = () => {};
const COLOR = new Set(['map', 'emissiveMap']);
const SAMPLING = ['wrapS', 'wrapT', 'channel', 'colorSpace', 'flipY', 'minFilter', 'magFilter'] as const;
const plainUse = (t: THREE.Texture) => t.matrixAutoUpdate && t.rotation === 0 && t.offset.x === 0 && t.offset.y === 0 && t.repeat.x === 1 && t.repeat.y === 1 &&
  t.flipY === false && !t.premultiplyAlpha && t.generateMipmaps && t.minFilter === THREE.LinearMipmapLinearFilter && t.magFilter === THREE.LinearFilter &&
  t.format === THREE.RGBAFormat && t.type === THREE.UnsignedByteType;

function reads(m: Slots, slot: string) {
  switch (slot) {
    case 'aoMap': return 1;
    case 'roughnessMap': return 2;
    case 'metalnessMap': return 4;
    case 'emissiveMap': return 7;
    case 'map': return m.transparent || (m.alphaTest as number) > 0 || m.alphaHash || m.alphaToCoverage || m.opacityNode || m.maskNode ? 15 : 7;
    default: return 0;
  }
}

const kind = (mask: number) => (mask & 8 ? 'cover' : mask === 7 ? 'color' : `data${mask}`);

const LENDS = new Set<string | null>(['RGBA', 'BGRA', 'RGBX', 'BGRX']);
function lend(img: ImageBitmap): VideoFrame | null {
  if (typeof VideoFrame === 'undefined' || !/Chrome\/\d+/.test(navigator.userAgent)) return null;
  try {
    const f = new VideoFrame(img, { timestamp: 0 });
    if (LENDS.has(f.format) && f.codedWidth === img.width && f.codedHeight === img.height && f.colorSpace.transfer === 'iec61966-2-1' && f.colorSpace.primaries === 'bt709') return f;
    f.close();
  } catch {   }
  return null;
}

const PROBED = [200, 40, 90, 255, 13, 201, 77, 128, 100, 150, 60, 64, 30, 90, 250, 255];
let lends: Promise<boolean> | undefined;
const canLend = () => (lends ??= (async () => {
  if (typeof VideoFrame === 'undefined') return false;
  const img = await createImageBitmap(new ImageData(new Uint8ClampedArray(PROBED), 2, 2), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  try {
    const f = lend(img), d = f && (await stored(f, 2, 2));
    return !!d && PROBED.every((v, i) => d[i] === v);
  } finally { img.close(); }
})().catch(() => { lends = undefined; return false; }));

export class Lean {
  private held = new WeakMap<object, Held[]>();
  private lanes: Lane[] = [];
  private turn = 0;
  private next = 0;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private health = new Health();
  private get broken() { return this.health.down; }
  private most: number;
  private r: THREE.WebGPURenderer;
  readonly stats = { made: 0, refused: 0, before: 0, after: 0 };

  static open(r: THREE.WebGPURenderer | undefined): Lean | null {
    if (!r || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof ImageBitmap === 'undefined') return null;
    try { return r.hasFeature?.('texture-compression-bc') ? new Lean(r) : null; } catch { return null; }
  }

  private constructor(r: THREE.WebGPURenderer) {
    this.r = r;
    this.most = Math.max(1, Math.min(2, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4) - 2));
  }

  private encode(job: LeanJob, mayLend = true): Promise<Mip[] | null> {
    if (this.broken) { this.health.lost++; return Promise.resolve(null); }
    clearTimeout(this.idle);
    let l = this.lanes.find((x) => !x.jobs.size);
    if (!l && this.lanes.length < this.most) {
      try {
        const lane: Lane = (l = { w: new Worker(new URL('./lean-worker.ts', import.meta.url), { type: 'module' }), jobs: new Map(), fuse: new Fuse(PATIENCE.worker, () => this.lose(lane)) });
        lane.w.onmessage = (e: MessageEvent<{ id: number; mips?: Mip[] | null; err?: string; retry?: boolean }>) => {
          if (e.data.err) console.warn('[heroes] bc7', e.data.err);
          this.health.good();
          const done = lane.jobs.get(e.data.id); lane.jobs.delete(e.data.id); done?.(e.data.mips ?? null, e.data.retry);
          lane.fuse.off(); if (lane.jobs.size) lane.fuse.arm();
          clearTimeout(this.idle);
          this.idle = setTimeout(() => this.stop(), 15000);
        };
        lane.w.onerror = (e) => { e.preventDefault(); this.lose(lane); };
        this.lanes.push(lane);
      } catch { this.health.bad(); return Promise.resolve(null); }
    }
    const lane = (l ??= this.lanes[this.turn++ % this.lanes.length]), id = this.next++;
    return new Promise((done) => {
      const img = job.image as ImageBitmap, f = mayLend ? lend(img) : null;
      lane.jobs.set(id, (m, retry) => done(retry && !(job.mask & 8) ? this.encode(job, false) : m));
      lane.fuse.arm();
      if (f) {
        try { lane.w.postMessage({ id, ...job, image: f }, [f]); return; } catch { f.close(); }
      }
      try { lane.w.postMessage({ id, ...job }); } catch { lane.jobs.delete(id); if (!lane.jobs.size) lane.fuse.off(); done(null); }
    });
  }

  private lose(l: Lane) {
    if (!this.lanes.includes(l)) return;
    this.health.bad();
    unlink(this.lanes, l);
    l.fuse.off(); l.w.terminate();
    for (const f of l.jobs.values()) f(null);
    l.jobs.clear();
  }

  private discard(t: THREE.Texture) { this.count(t, -1); evict(t); }

  private stop(now = false) {
    if (!now && this.lanes.some((l) => l.jobs.size)) return;
    for (const l of this.lanes) { l.fuse.off(); l.w.terminate(); for (const f of l.jobs.values()) f(null); l.jobs.clear(); }
    this.lanes = [];
  }

  private async make(t: THREE.Texture, mask: number, cut = 0) {
    const { width: w, height: h } = t.image as ImageBitmap, lends = await canLend();
    if (!lends && mask & 8) { this.stats.refused++; return null; }
    const own = t.image instanceof ImageBitmap ? null : await sharedEntry(t.source)?.again?.();
    const img = own ?? (t.image as ImageBitmap);
    let mips: Mip[] | null = null;
    try { if (img instanceof ImageBitmap && img.width === w && img.height === h) mips = await this.encode({ image: img, width: w, height: h, srgb: t.colorSpace === THREE.SRGBColorSpace, mask }, lends); } finally { own?.close(); }
    if (!mips) { this.stats.refused++; return null; }
    const kept = tail(mips, cut) as Mip[];
    const out = new THREE.CompressedTexture(kept as THREE.CompressedTextureMipmap[], kept[0].width, kept[0].height, THREE.RGBA_BPTC_Format as THREE.CompressedPixelFormat, THREE.UnsignedByteType);
    out.generateMipmaps = false; out.minFilter = THREE.LinearMipmapLinearFilter; out.magFilter = THREE.LinearFilter;
    out.flipY = false; out.wrapS = t.wrapS; out.wrapT = t.wrapT; out.colorSpace = t.colorSpace; out.channel = t.channel; out.name = t.name;
    out.needsUpdate = true;
    if (kept !== mips) noteTrim(out, w, h);
    this.stats.made++; this.count(out, 1);
    if (canReside(this.r)) reside(this.r, out, kept);
    return out;
  }

  private count(t: THREE.Texture, sign: number) {
    const { width, height } = t.image as { width: number; height: number }, n = (sign * width * height) / 1048576;
    this.stats.before += (n * 16) / 3; this.stats.after += (n * 4) / 3;
  }

  async dress(mats: Iterable<THREE.Material>, sight?: Sight): Promise<() => void> {
    if (this.broken) return NONE;
    const use = new Map<object, Use>();
    for (const m of mats as unknown as Iterable<Slots>) for (const slot in m) {
      const t = m[slot] as THREE.Texture | null;
      if (t?.isTexture !== true || t.constructor !== THREE.Texture) continue;
      const img = t.image as ImageBitmap;
      if (!img || !(img instanceof ImageBitmap || sharedEntry(t.source)?.again) || img.width % 4 || img.height % 4 || img.width * img.height < 256 * 256 || !img.width) continue;
      let u = use.get(t.source);
      if (!u) use.set(t.source, (u = { t, mask: 0, ok: true, at: [] }));
      const bits = reads(m, slot);
      const first = u.t;
      if (!bits || !plainUse(t) || SAMPLING.some((k) => t[k] !== first[k])) u.ok = false;
      u.mask |= bits; u.at.push([m, slot]);
    }
    const mine: [object, Held][] = [];
    await Promise.all([...use].map(async ([src, u]) => {
      if (!u.ok || !u.mask || new Set(u.at.map(([, slot]) => COLOR.has(slot))).size > 1) return;
      const { width, height } = u.t.image as ImageBitmap, cut = sight ? surplus(width, height, sight(src)) : 0, edge = (width * height) / 4 ** cut;
      const key = `${kind(u.mask)}|${u.t.wrapS}|${u.t.wrapT}|${u.t.channel}|${u.t.colorSpace}`;
      let list = this.held.get(src);
      if (!list) this.held.set(src, (list = []));
      let e = list.find((x) => x.key === key && x.edge >= edge);
      if (!e) {
        const lost = this.health.lost, all = list;
        const made = this.make(u.t, u.mask, cut).catch(() => null).then((t) => { if (!t && this.health.lost !== lost) unlink(all, fresh); return t; });
        const fresh: Held = (e = { key, edge, users: 0, made: bounded(made, this.health, () => unlink(all, fresh), (t) => this.discard(t)) });
        list.push(e);
      }
      e.users++; mine.push([src, e]);
      const t = await e.made;
      if (t) for (const [m, slot] of u.at) m[slot] = t;
    }));
    return () => {
      for (const [src, e] of mine.splice(0)) {
        if (--e.users > 0) continue;
        unlink(this.held.get(src), e);
        void e.made.then((t) => { if (t) this.discard(t); });
      }
    };
  }
}
