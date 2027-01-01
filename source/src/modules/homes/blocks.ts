

import { awakeTimeout } from '../../core/awake.ts';
import * as THREE from 'three/webgpu';
import { materialNormal } from 'three/tsl';
import { shelveImage } from '../../core/kept-images.ts';
import { Preload } from '../../core/preload-pace.ts';
import { BurstPace } from '../../core/seamless/burst-pace.ts';
import type { Stages } from '../../core/staged-images.ts';
import { encodedOf, type Encoded, type Kind } from '../../core/texel-fit.ts';
import type { Ctx } from '../../core/types.ts';
import { carryImage } from '../../core/ultra-swap.ts';
import type { Codec, Mip } from '../heroes/blocks.ts';
import { releaseShaders } from '../../core/seamless/uber.ts';
import { hookNormals, releaseNormals, shareNormals } from './early-normals.ts';
import { crewFor, EarlyCopies, prominence, weightOf, type Eye } from './seamless/burst-late.ts';
import { effortKey, encodersFor, isUnfit, markUnfit } from './preload-effort.ts';
import { Due, OutsideCopies } from './seamless/weston-outside.ts';

type Any = any;
type Slots = Record<string, THREE.Texture | null>;

export interface Job { id: number; blob: Blob; width: number; height: number; codec: Codec; srgb: boolean }
export type Encoder = (job: Omit<Job, 'id'>) => Promise<Mip[] | null>;

const AS: Record<string, Kind> = { map: 'colour', emissiveMap: 'colour', normalMap: 'normal', roughnessMap: 'data', metalnessMap: 'data', aoMap: 'data' };
const EVERY = 1;
const GRACE = 1000, STALL = 15000;


const twoWay = new WeakSet<object>();
let aligned: boolean | undefined;

function asPacked(t: THREE.Texture | null | undefined, f: () => Any): Any {
  if (!t || !twoWay.has(t)) return f();
  const was = t.format;
  t.format = THREE.RED_GREEN_RGTC2_Format as unknown as THREE.PixelFormat;
  try { return f(); } finally { t.format = was; }
}
function align(r: Any) {
  if (aligned !== undefined) return aligned;
  aligned = false;
  const node: Any = (materialNormal as Any)?.constructor?.prototype, first = r._objects?._renderObjects?.values?.().next?.().value;
  const ro = first && Object.getPrototypeOf(first);
  if (!ro) { aligned = undefined; return false; }
  if (typeof node?.setup !== 'function' || typeof ro.getMaterialCacheKey !== 'function') return false;
  const setup = node.setup, key = ro.getMaterialCacheKey;
  node.setup = function (this: Any, b: Any) { return this.scope !== 'normal' ? setup.call(this, b) : asPacked(b.context?.material?.normalMap, () => setup.call(this, b)); };
  ro.getMaterialCacheKey = function (this: Any) { return asPacked(this.material?.normalMap, () => key.call(this)); };
  return (aligned = true);
}


class Workers {
  private idle: Worker[] = [];
  private all = new Set<Worker>();
  private open = new Set<() => void>();
  private next = 0;
  private rest: ReturnType<typeof setTimeout> | undefined;
  broken = false;

  encode: Encoder = (job) => new Promise((done) => {
    if (this.broken) { done(null); return; }
    clearTimeout(this.rest);
    let w = this.idle.pop();
    try {
      if (!w) this.all.add((w = new Worker(new URL('./blocks-worker.ts', import.meta.url), { type: 'module' })));
      const W = w, id = this.next++, stop = () => done(null);
      this.open.add(stop);
      W.onmessage = (e: MessageEvent<{ id: number; mips?: Mip[] | null; err?: string }>) => {
        this.open.delete(stop);
        if (e.data.err) console.warn('[homes] blocks', e.data.err);
        this.idle.push(W);
        if (this.idle.length === this.all.size) this.rest = setTimeout(() => this.stop(), 5000);
        done(e.data.mips ?? null);
      };
      W.onerror = (e) => { e.preventDefault(); this.broken = true; this.stop(); };
      W.postMessage({ ...job, id });
    } catch { this.broken = true; this.stop(); done(null); }
  });

  stop() {
    clearTimeout(this.rest);
    for (const w of this.all) w.terminate();
    for (const f of this.open) f();
    this.all.clear(); this.open.clear(); this.idle = [];
  }
}
const workers = new WeakMap<object, Workers>();


interface Item {
  src: Encoded; codec: Codec; srgb: boolean;
  uses: { tex: THREE.Texture; at: [Slots, string][] }[];
  state: 'wait' | 'busy' | 'done';
  staged?: boolean; ahead?: boolean; held?: boolean; key?: string;
  back?: () => void;
  made: [src: THREE.Texture, at: [Slots, string][], to: THREE.Texture][];
}

const sampling = (t: THREE.Texture) => [t.channel, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.rotation, t.offset.x, t.offset.y, t.repeat.x, t.repeat.y, t.center.x, t.center.y, t.matrixAutoUpdate ? '' : t.matrix.elements.join()].join('|');
const NONE = new Uint8Array(0);
const kept = new WeakSet<THREE.Texture>();
const srcOf = (i: Item) => i.uses[0].tex.source;
const whole = (i: Item) => { const img = i.uses[0].tex.image as { width: number; height: number } | null; return img?.width === i.src.width && img.height === i.src.height; };

function hold(t: THREE.Texture) {
  kept.add(t);
  t.dispose = () => {};
  t.clone = () => t;
  t.mipmaps = (t.mipmaps as unknown as Mip[]).map((m) => ({ data: NONE, width: m.width, height: m.height })) as unknown as THREE.Texture['mipmaps'];
  t.source.dataReady = false;
}
function drop(t: THREE.Texture) { if (kept.delete(t)) THREE.Texture.prototype.dispose.call(t); }

export class HomeBlocks {
  readonly stats = { waiting: 0, busy: 0, done: 0, saved: 0 };
  private r: Any;
  private encode: Encoder;
  private lanes: number;
  private items: Item[] = [];
  private on = false;
  private due = 0;
  private gone = false;
  private stages: Stages | null = null;
  private burst = 0;
  private pace = new Preload();
  private pressed = false; private rushed = false;
  private grace: ReturnType<typeof setTimeout> | undefined;
  private bySource = new Map<object, Item>();
  private root: THREE.Object3D;
  private soon: { copies: EarlyCopies; crew: number; pace: BurstPace; eye: () => Eye } | null = null;
  private hurried = false;
  private outer = new Due<Item>(); private front: BurstPace | null = null;
  private behind: { done: Promise<void>; end: () => void } | null = null;

  constructor(r: THREE.WebGPURenderer, root: THREE.Object3D, encode: Encoder, lanes = 2, normals = align(r), source: (t: THREE.Texture) => Encoded | undefined = encodedOf) {
    this.r = r; this.encode = encode; this.lanes = lanes; this.root = root;
    const found = new Map<object, { item: Item; ok: boolean }>(), mats = new Set<THREE.Material>();
    root.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of [m].flat()) mats.add(x); });
    for (const m of mats) {
      const M = m as THREE.MeshStandardMaterial;
      for (const slot of Object.keys(m)) {
        const t = (m as unknown as Slots)[slot];
        if (t?.isTexture !== true || (t as THREE.CompressedTexture).isCompressedTexture) continue;
        const src = source(t);
        if (!src) continue;
        const srgb = t.colorSpace === THREE.SRGBColorSpace;
        let f = found.get(t.source);
        if (!f) found.set(t.source, (f = { ok: normals || src.kind !== 'normal', item: { src, codec: src.kind === 'normal' ? 'bc5' : 'bc1', srgb, uses: [], state: 'wait', made: [] } }));
        if (AS[slot] !== src.kind || srgb !== f.item.srgb || t.flipY || t.format !== THREE.RGBAFormat || t.type !== THREE.UnsignedByteType || !M.isMeshStandardMaterial) f.ok = false;
        else if (slot === 'map' ? m.transparent || m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage : slot === 'normalMap' && M.normalMapType !== THREE.TangentSpaceNormalMap) f.ok = false;
        let u = f.item.uses.find((q) => q.tex === t);
        if (!u) f.item.uses.push((u = { tex: t, at: [] }));
        u.at.push([m as unknown as Slots, slot]);
      }
    }
    for (const { item, ok } of found.values()) {
      if (!ok) continue;
      if (item.codec === 'bc5') for (const u of item.uses) twoWay.add(u.tex);
      this.items.push(item); this.bySource.set(srcOf(item), item);
    }
    const gain = (i: Item) => i.src.width * i.src.height * (i.codec === 'bc1' ? 2 : 1);
    this.items.sort((a, b) => gain(b) - gain(a));
    this.stats.waiting = this.items.length;
  }

  private stored(t: THREE.Texture) {
    const T = this.r._textures;
    if (!T.has(t)) return false;
    const d = T.get(t);
    return d.isDefaultTexture === false && d.version === t.version;
  }

  stage(stages: Stages, burst = this.lanes) {
    if (this.gone) return;
    for (const i of this.items) i.staged = stages.has(srcOf(i));
    this.stages = stages; this.burst = Math.max(burst, this.lanes);
    stages.serve({
      begin: () => {
        this.pressed = this.rushed = false;
        for (const i of this.items) if (i.staged && i.state !== 'done' && !this.gone) i.ahead = stages.defer(srcOf(i));
        this.claimOuter();
        queueMicrotask(() => this.pump());
      },
      press: (rush) => this.press(rush),
    });
  }
  private get early() { return !!this.stages?.full; }
  get serves() { return !!this.stages; }
  shows(t: THREE.Texture) { return this.hurried && !!this.stages?.deferred(t.source); }

  expect(copies: EarlyCopies, crew: number, eye: () => Eye) {
    const pace = new BurstPace(); pace.after = true; pace.hurry();
    this.soon = { copies, crew, pace, eye };
    copies.handOver(this.items.filter((i) => i.state === 'wait').map(srcOf));
  }

  private owe(S: Stages) {
    const W = this.soon!, first = !this.hurried;
    this.hurried = true; this.pressed = this.rushed = false; clearTimeout(this.grace);
    S.bound();
    for (const i of this.items) if (i.staged && i.state !== 'done' && !i.ahead && !this.gone) i.ahead = S.defer(srcOf(i));
    this.claimOuter();
    if (first) {
      const { at, look, parent } = W.eye(), seen = prominence(this.root, at, look, parent);
      const rank = (i: Item) => (W.copies.started(srcOf(i)) ? 1e6 : 0) + (this.outer.has(i) ? (W.copies.arrived ? -1e3 : 1e3) : 0) + (seen.get(srcOf(i)) ?? 0) * weightOf(i.src.kind);
      const by = new Map(this.items.map((i) => [i, rank(i)]));
      this.items.sort((a, b) => by.get(b)! - by.get(a)!);
    }
    queueMicrotask(() => this.pump());
  }

  private claimOuter() {
    const C = this.soon?.copies;
    if (!(C instanceof OutsideCopies) || this.front) return;
    for (const i of this.items) if (i.ahead && i.state === 'wait' && C.outside(srcOf(i))) this.outer.add(i);
    if (!this.outer.size) return;
    this.front = new BurstPace(); this.front.hurry();
    const rank = (i: Item) => (this.outer.has(i) ? 2 : 0) + (C.started(srcOf(i)) ? 1 : 0);
    this.items.sort((a, b) => rank(b) - rank(a));
  }
  after(work: Promise<unknown>) {
    let end!: () => void;
    const done = new Promise<void>((ok) => { end = () => { if (this.behind?.done === done) this.behind = null; ok(); }; });
    this.behind = { done, end }; work.then(end, end);
  }
  outside(ms: number) { return this.outer.wait(ms); }

  release() {
    const S = this.stages;
    if (!S) return;
    this.hurried = false; this.released = true; this.behind?.end();
    for (const i of this.items) if (i.ahead) {
      if (S.deferred(srcOf(i))) S.undefer(srcOf(i));
      this.outer.end(i);
      if (i.state !== 'done') i.ahead = false;
    }
    this.pressed = this.rushed = true;
    for (const i of this.items) if (i.state !== 'done') this.miss(i);
  }
  private released = false;

  private press(rush: boolean) {
    const S = this.stages;
    if (!S) return;
    this.behind?.end();
    if (this.soon && !this.released && (this.hurried || this.soon.copies.on())) { this.owe(S); return; }
    const first = !this.pressed;
    this.pressed = true; this.rushed ||= rush;
    for (const i of this.items) {
      if (i.state === 'done') continue;
      if (i.ahead && (rush || i.state !== 'busy')) { S.undefer(srcOf(i)); this.outer.end(i); }
      if (this.rushed || i.state === 'wait') this.miss(i);
    }
    if (first && !rush) { clearTimeout(this.grace); this.grace = setTimeout(() => this.stages?.undefer(), GRACE); (this.grace as { unref?: () => void }).unref?.(); }
    queueMicrotask(() => this.pump());
  }

  expects(t: THREE.Texture) {
    const i = this.bySource.get(t.source);
    if (!i || i.state === 'done' || !this.early || this.rushed) return false;
    if (this.hurried && i.ahead) { i.held = true; return true; }
    if (i.state !== 'busy' && (this.pressed || !(i.ahead || this.lead?.().hidden))) return false;
    i.held = true;
    return true;
  }
  owes(source: object) { const i = this.bySource.get(source); return !!i && !this.gone && (i.state !== 'done' || !!i.ahead); }
  missed: ((t: THREE.Texture) => void) | null = null;
  lead: (() => { seconds: number; hidden: boolean }) | null = null;
  private sound: () => boolean = () => true;

  known(home: string, sound: () => boolean) {
    this.sound = sound;
    for (const i of this.items) {
      i.key = effortKey(home, i.uses[0].tex.name, i.src.blob.size, i.src.width, i.src.height, i.codec);
      if (i.state === 'wait' && isUnfit(i.key)) { i.state = 'done'; this.stats.waiting--; }
    }
  }
  private get crew() {
    if (!this.lead || this.outer.size) return this.burst;
    let texels = 0;
    for (const i of this.items) if (i.state !== 'done') texels += i.src.width * i.src.height;
    return encodersFor(texels, this.lead().seconds, this.lanes, this.burst);
  }

  tick(dt: number, on: boolean) {
    if (this.gone || !this.items.length) return;
    if (on && !this.on) this.due = 0;
    this.on = on;
    if ((!on && !this.early) || (this.due -= dt) > 0) return;
    this.due = EVERY;
    if (this.early) {
      this.stages!.recheck();
      if (this.lead && !this.lead().hidden) for (const i of this.items) if (i.held && !i.ahead && i.state === 'wait') this.miss(i);
    }
    this.pump();
  }

  private pump() {
    if (this.gone || (!this.on && !this.early)) return;
    if (this.hurried && this.stages && this.early && !this.pressed) {
      const S = this.stages, W = this.soon!;
      for (const i of this.items) {
        if (!i.ahead || i.state !== 'wait') continue;
        if (!S.deferred(srcOf(i))) { i.ahead = false; continue; }
        if (this.stats.busy >= W.crew && !W.copies.started(srcOf(i))) break;
        void this.swap(i);
      }
      if (this.stats.busy >= this.lanes || this.items.some((i) => i.ahead && i.state !== 'done')) return;
    }
    const S = this.stages, crew = S && this.early ? this.crew : this.burst;
    if (S) {
      if (!this.early) {
        this.pressed = this.rushed = this.hurried = this.released = false;
        for (const i of this.items) {
          if (i.state !== 'wait') continue;
          if (i.ahead) { i.ahead = false; S.undefer(srcOf(i)); this.outer.end(i); }
          this.miss(i);
        }
        if (!this.on) return;
      } else if (!this.pressed) {
        let others = this.items.filter((i) => i.state === 'busy' && !i.ahead).length;
        const rest = (i: Item) => {
          if (!i.uses.some((u) => u.at.some(([m, s]) => m[s] === u.tex))) { i.state = 'done'; this.stats.waiting--; return; }
          others++; void this.swap(i);
        };
        if (crew > 1 && !others && !this.outer.size) { const i = this.items.find((q) => q.state === 'wait' && !q.ahead && whole(q)); if (i && this.stats.busy < crew) rest(i); }
        for (const i of this.items) {
          if (!i.ahead || i.state !== 'wait') continue;
          if (!S.deferred(srcOf(i))) { i.ahead = false; this.outer.end(i); continue; }
          if (this.stats.busy >= crew && !(this.outer.has(i) && this.soon!.copies.started(srcOf(i)))) return;
          void this.swap(i);
        }
      }
      if (this.early && !this.rushed && !(this.pressed && S.busy)) for (const i of this.items) {
        if (this.stats.busy >= (this.pressed ? this.lanes : crew)) return;
        if (i.state !== 'wait' || !whole(i)) continue;
        if (!i.uses.some((u) => u.at.some(([m, s]) => m[s] === u.tex))) { i.state = 'done'; this.stats.waiting--; continue; }
        void this.swap(i);
      }
    }
    for (const i of this.items) {
      if (this.stats.busy >= this.lanes) return;
      if (i.state !== 'wait' || (!this.on && !i.staged)) continue;
      const live = i.uses.filter((u) => u.at.some(([m, s]) => m[s] === u.tex));
      if (!live.length) { i.state = 'done'; this.stats.waiting--; continue; }
      if (!whole(i) || !live.some((u) => this.stored(u.tex))) continue;
      void this.swap(i);
    }
  }

  private async swap(i: Item) {
    i.state = 'busy'; this.stats.waiting--; this.stats.busy++;
    const blob = i.src.blob, width = i.src.width & ~3, height = i.src.height & ~3;
    let mips: Mip[] | null = null;
    const stall = this.stages ? awakeTimeout(() => this.giveUp(), STALL) : undefined;
    const job = { blob, width, height, codec: i.codec, srgb: i.srgb };
    try { mips = await (this.soon ? this.soon.copies.take(srcOf(i), job) : this.encode(job)); } catch {   }
    stall?.();
    const fits = mips?.[0]?.width === width && mips[0].height === height;
    if (this.stages && !this.gone) {
      this.stats.busy--;
      if (!mips && i.key && this.sound()) markUnfit(i.key);
      void this.land(i, fits ? mips : null);
      this.pump();
      return;
    }
    this.stats.busy--;
    if (this.gone) return;
    if (mips && !whole(i)) { i.state = 'wait'; this.stats.waiting++; this.pump(); return; }
    i.state = 'done';
    if (fits) try { this.put(i, mips!); } catch (err) { console.warn('[homes] blocks', err); }
    this.pump();
  }

  private async land(i: Item, mips: Mip[] | null) {
    i.state = 'done';
    const src = srcOf(i);
    if (mips) {
      const bytes = mips.reduce((n, m) => n + m.data.byteLength, 0);
      if (this.behind && !this.hurried && !this.outer.has(i)) await this.behind.done;
      await (this.hurried ? (this.outer.has(i) ? this.front! : this.soon!.pace) : this.pace).run(() => {
        if (this.gone) return;
        i.ahead = true;
        try { this.put(i, mips); } catch (err) { console.warn('[homes] blocks', err); }
      }, bytes);
    }
    i.ahead = false; this.outer.end(i);
    if (this.gone) return;
    const left = i.uses.filter((u) => u.at.some(([m, s]) => m[s] === u.tex));
    if (i.staged && this.stages) {
      if (i.made.length && !left.length) { if (!whole(i)) this.stages.cover(src); else this.stages.undefer(src); } else this.stages.undefer(src);
    }
    this.miss(i);
  }
  private miss(i: Item) {
    if (!i.held) return;
    i.held = false;
    for (const u of i.uses) if (!this.stored(u.tex) && u.at.some(([m, s]) => m[s] === u.tex)) this.missed?.(u.tex);
  }

  private giveUp() {
    const S = this.stages;
    if (!S) return;
    this.stages = null; S.serve(null);
    for (const i of this.items) { this.outer.end(i); this.miss(i); }
  }

  private put(i: Item, mips: Mip[]) {
    const bytes = mips.reduce((s, m) => s + m.data.byteLength, 0), by = new Map<string, THREE.Texture>();
    const keys = new Set(i.uses.filter((u) => i.ahead || this.stored(u.tex)).map((u) => sampling(u.tex)));
    const format = (i.codec === 'bc1' ? THREE.RGB_S3TC_DXT1_Format : THREE.RED_GREEN_RGTC2_Format) as THREE.CompressedPixelFormat;
    for (const u of i.uses) {
      const at = u.at.filter(([m, s]) => m[s] === u.tex), t = u.tex, k = sampling(t);
      if (!at.length || !keys.has(k)) continue;
      let c = by.get(k);
      if (!c) {
        c = new THREE.CompressedTexture(mips as unknown as THREE.CompressedTextureMipmap[], mips[0].width, mips[0].height, format, THREE.UnsignedByteType);
        c.name = t.name; c.flipY = false; c.generateMipmaps = false; c.colorSpace = t.colorSpace; c.channel = t.channel; c.mapping = t.mapping;
        c.wrapS = t.wrapS; c.wrapT = t.wrapT; c.minFilter = t.minFilter; c.magFilter = t.magFilter; c.anisotropy = t.anisotropy;
        c.offset.copy(t.offset); c.repeat.copy(t.repeat); c.center.copy(t.center); c.rotation = t.rotation; c.matrixAutoUpdate = t.matrixAutoUpdate; c.matrix.copy(t.matrix);
        c.needsUpdate = true; carryImage(t, c);
        this.r.initTexture(c);
        if (!this.stored(c)) { c.dispose(); break; }
        hold(c); by.set(k, c);
        this.stats.saved -= bytes;
      }
      if (!i.back) i.back = shelveImage(t.source);
      for (const [m, s] of at) m[s] = c;
      i.made.push([t, at, c]);
      if (this.stored(t) || (i.ahead && u === i.uses[0])) this.stats.saved += (i.src.width * i.src.height * 16) / 3;
      t.dispose();
    }
    if (by.size) this.stats.done++;
  }

  dispose() {
    if (this.gone) return;
    if (this.soon) { this.soon.pace.dropped = true; this.soon.pace.hurry(); this.soon.copies.drop(); }
    if (this.front) { this.front.dropped = true; this.front.hurry(); for (const i of this.items) this.outer.end(i); }
    this.gone = true; this.pace.hurry(); clearTimeout(this.grace); this.missed = null;
    if (this.stages) { for (const i of this.items) if (i.staged) this.stages.uncover(srcOf(i)); this.stages.serve(null); this.stages = null; }
    for (const i of this.items) {
      for (const [t, at, c] of i.made) { for (const [m, s] of at) if (m[s] === c) m[s] = t; drop(c); }
      i.back?.();
      if (i.codec === 'bc5') for (const u of i.uses) twoWay.delete(u.tex);
    }
    this.items = [];
  }
}


const homes = new WeakMap<THREE.Object3D, HomeBlocks>();
const able = new WeakMap<object, boolean>();

export const packsAhead = (ctx: Ctx) => !ctx.config?.capture && canPack(ctx.renderer) && !workers.get(ctx.renderer)?.broken;
function canPack(r: Any) {
  if (!r) return false;
  if (!able.has(r)) able.set(r, !!r.backend?.isWebGPUBackend && !!r.hasFeature?.('texture-compression-bc') && typeof r.initTexture === 'function' && typeof r._textures?.has === 'function' && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined');
  return able.get(r)!;
}

const crewNow = () => crewFor(navigator.hardwareConcurrency || 4);
export function earlyCopies(ctx: Ctx, when: () => boolean, inside: () => boolean) {
  const r = ctx.renderer as Any;
  if (!packsAhead(ctx)) return null;
  let w = workers.get(r);
  if (!w) workers.set(r, (w = new Workers()));
  const cores = navigator.hardwareConcurrency || 4;
  return cores < 6 ? new EarlyCopies(w.encode, crewNow(), when, inside) : new OutsideCopies(w.encode, crewNow(), when, inside, 2, cores >= 8 ? 4 : 3);
}
export function oweCopies(ctx: Ctx, o: THREE.Object3D, copies: EarlyCopies | null, parent?: THREE.Object3D) {
  const b = homes.get(o);
  if (!copies) return;
  if (!b?.serves) { copies.drop(); return; }
  b.expect(copies, crewNow(), () => ({ at: ctx.camera.getWorldPosition(new THREE.Vector3()), look: ctx.camera.getWorldDirection(new THREE.Vector3()), parent }));
}

export function packHome(ctx: Ctx, o: THREE.Object3D, stages?: Stages | null, home = '') {
  const r = ctx.renderer as Any;
  if (!r || !o || homes.has(o) || !canPack(r)) return;
  let w = workers.get(r);
  if (!w) workers.set(r, (w = new Workers()));
  try {
    const cores = navigator.hardwareConcurrency || 4, b = new HomeBlocks(r, o, w.encode, cores >= 6 ? 2 : 1);
    homes.set(o, b);
    oneNormalShader(ctx, o);
    if (stages && packsAhead(ctx)) { const W = w; b.known(home, () => !W.broken); b.stage(stages, cores >= 8 ? 4 : cores >= 6 ? 3 : 1); }
  } catch (err) { console.warn('[homes] blocks', err); }
}

let one: boolean | undefined;
export const twoChannels = (t: THREE.Texture) => twoWay.has(t) || (t.format as number) === THREE.RED_GREEN_RGTC2_Format || t.format === THREE.RGFormat || (t.format as number) === THREE.RG11_EAC_Format;
export function oneNormalShader(ctx: Ctx, root: THREE.Object3D) {
  const r = ctx.renderer as Any;
  if (!canPack(r) || !align(r)) return;
  one ??= hookNormals((materialNormal as Any).constructor.prototype, Object.getPrototypeOf(r._objects._renderObjects.values().next().value));
  if (one) shareNormals(root, twoChannels);
}

export const copiesOf = (o: THREE.Object3D): HomeBlocks | undefined => homes.get(o);

export const packHomeTick = (o: THREE.Object3D | null | undefined, dt: number, inside: boolean) => { if (o) homes.get(o)?.tick(dt, inside); };

export function unpackHome(o: THREE.Object3D) { homes.get(o)?.dispose(); homes.delete(o); releaseShaders(o); releaseNormals(); }
