
import type * as THREE from 'three/webgpu';
import { Preload } from './preload-pace.ts';
import { notedSize } from './slim/texpath-files.ts';
import { BurstPace, hidden } from './seamless/burst-pace.ts';
import { kindAt, WORTH_HOLDING, type LateStages, type OfferKind } from './seamless/burst-stages.ts';

type Any = any;
type Pic = { width: number; height: number; close?: () => void };
type Decoded = ImageBitmap | THREE.Texture;
type Mips = THREE.Texture['mipmaps'];
export interface Entry { key: string; ready: Promise<THREE.Texture>; users: number; open: boolean; textures: THREE.Texture[] }
interface Codec {
  size(b: Uint8Array): [number, number] | null; fit(w: number, h: number, cap: number): [number, number];
  intact?(e: Entry): boolean;
  refill?(e: Entry, img: ImageBitmap, again: () => Promise<ImageBitmap>): () => void;
  renew?(source: object, w: number, h: number, swap: () => void): void;
  shelved?(source: object): boolean;
}
let codec: Codec | null = null;
export function serveStages(c: Codec) { codec = c; }

export interface StagePlan {
  pick(json: Any): Map<number, number>;
  edge(w: number, h: number, tag: number): number;
}

interface Image {
  e: Entry; low: number; full: number;
  whole: { width: number; height: number };
  get(cap: number): Promise<Decoded>;
  again(): Promise<ImageBitmap>;
  data: Pic; big: boolean;
  more: THREE.Texture[];
  gone: boolean; failed?: boolean; leaving?: Promise<void>;
  aside?: 'wait' | 'covered';
  held?: boolean;
  lent?: boolean;
}

export interface StandIns {
  begin(): void;
  press?(rush: boolean): void;
}

const LANES = 4, RUSH = 8;

const pending = new WeakMap<object, Map<string, Stages>>();
const owners = new WeakMap<object, Stages>();
const staged = new WeakMap<Entry, { s: Stages; im: Image }>();
let watching = 0;

const isTex = (d: Decoded): d is THREE.Texture => (d as THREE.Texture).isTexture === true;
const picOf = (d: Decoded) => (isTex(d) ? d.image : d) as Pic;
const mipsOf = (d: Decoded): Mips | null => (isTex(d) && (d as THREE.CompressedTexture).isCompressedTexture ? d.mipmaps : null);
const close = (p: unknown) => (p as Pic | undefined)?.close?.();
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export function stageImages(assets: object, path: string, plan: StagePlan, renderer: unknown, full: boolean) {
  const s = new Stages(plan, renderer, full);
  let m = pending.get(assets);
  if (!m) pending.set(assets, (m = new Map()));
  m.set(path, s);
  queueMicrotask(() => { if (m.get(path) === s) m.delete(path); });
  return s;
}


export function claimStages(assets: object, path: string, hold: object) {
  const s = pending.get(assets)?.get(path);
  if (!s) return;
  pending.get(assets)!.delete(path);
  owners.set(hold, s);
}

export function stageOf(hold: object | null, json: Any, i: number) {
  const s = hold && codec && owners.get(hold);
  return s ? s.claim(json, i) : undefined;
}

export interface Claim { s: Stages; at: number; kind?: OfferKind; lent?: number }

export async function stageDecode<D extends Decoded>(c: Claim, e: Entry, blob: Blob, cap: number, decode: (cap: number) => Promise<D>, again?: (f: () => Promise<ImageBitmap>) => void): Promise<D> {
  const whole = () => decode(cap) as Promise<ImageBitmap>;
  again?.(whole);
  const known = notedSize(blob), size = known !== undefined ? known : codec!.size(new Uint8Array(await blob.slice(0, 65536).arrayBuffer()));
  const [w, h] = size ? codec!.fit(size[0], size[1], cap) : [0, 0], low = size ? c.s.edgeOf(c.at, w, h, c.lent) : 0;
  if (!low || c.s.handed || codec!.fit(size![0], size![1], low)[0] * 1.4 > w || e.users > 1 || c.s.over) return decode(cap);
  const kind = c.kind && w * h >= WORTH_HOLDING ? c.kind : undefined, held = !!kind && (c.s.holds() || (c.lent !== undefined && c.s.holdsAhead()));
  if (c.lent !== undefined && !held) {
    if (kind) c.s.spare(e, blob, kind, w, h, low, cap, (k) => decode(k));
    return decode(cap);
  }
  if (held) c.s.late!.offer({ key: e, blob, kind: kind!, width: w, height: h, inner: c.lent === undefined });
  const big = !held && (c.s.full || c.s.holds());
  const d = await decode(big ? cap : low), mips = mipsOf(d);
  if (isTex(d) && (mips ? mips.length < 2 : typeof picOf(d).close !== 'function')) return big ? d : (await decode(cap));
  const im = c.s.adopt(e, d, low, cap, big, (k) => decode(k));
  im.whole = { width: w, height: h };
  if (held) { im.held = true; im.aside = 'wait'; im.lent = c.lent !== undefined; }
  again?.(im.again);
  if (c.s.handed) void e.ready.then(() => c.s.leave(im), () => {});
  return d;
}

export function stagingLoader<A, P extends { name: string; afterRoot?: (g: any) => any }>(assets: object, path: string, hold: object | null, make: (parser: A) => P) {
  if (hold) claimStages(assets, path, hold);
  const s = hold && owners.get(hold);
  if (!s) return make;
  return (parser: A) => {
    const p = make(parser), after = p.afterRoot;
    if (after) p.afterRoot = (g: any) => s.showWhole(() => after.call(p, g));
    return p;
  };
}

export const foreign = (e: Entry, c?: Claim) => watching > 0 && staged.has(e) && (!c || staged.get(e)!.s !== c.s);

export function unstage(e: Entry | undefined): Promise<void> | undefined {
  if (!watching || !e) return;
  const q = staged.get(e);
  return q ? q.s.leave(q.im) : undefined;
}

export function unstageAll(hold: object): Promise<unknown> | undefined {
  const s = owners.get(hold);
  return s && !s.over ? s.handOver() : undefined;
}


function gpu(r: Any) {
  const T = r?._textures;
  return typeof T?.has === 'function' && typeof r.initTexture === 'function' ? T : null;
}
const resident = (T: Any, t: THREE.Texture) => T.has(t) && T.get(t).isDefaultTexture === false;

export class Stages {
  full: boolean;
  over = false;
  took = 0;
  private plan: StagePlan; private r: Any; private T: Any;
  private picks?: Map<number, number>;
  private list: Image[] = [];
  private bySource = new Map<object, Image>();
  private work: Promise<void> | null = null;
  private rush = false;
  private pacer = new Preload(); private brisk = false;
  private standIns: StandIns | null = null;
  private eager = new Set<THREE.Texture>();
  private strays: Map<object, THREE.Texture[]> | null = null;
  private sealed = false;
  late: LateStages | null = null;
  away = false;
  private cands?: Map<number, number>; private claimed = false;
  private spares: { e: Entry; blob: Blob; kind: OfferKind; w: number; h: number; low: number; cap: number; get: Image['get'] }[] = [];
  private awaited = new BurstPace();

  constructor(plan: StagePlan, renderer: unknown, full: boolean) { this.plan = plan; this.r = renderer; this.T = gpu(renderer); this.full = full; }

  get handed() { return this.sealed; }
  get count() { return this.list.length; }
  get sharp() { for (const im of this.list) if (!im.big && !im.failed && im.aside !== 'covered') return false; return true; }
  get busy() { return !!this.work; }

  claim(json: Any, i: number): Claim | undefined {
    this.picks ??= this.plan.pick(json);
    if (this.sealed) return undefined;
    if (this.late) {
      this.cands ??= this.late.candidates(json);
      const tag = this.cands.get(i), kind = tag === undefined ? null : kindAt(json, i);
      if (kind) return this.picks.has(i) ? { s: this, at: i, kind } : { s: this, at: i, kind, lent: tag };
    }
    return this.picks.has(i) ? { s: this, at: i } : undefined;
  }
  edgeOf(i: number, w: number, h: number, tag?: number) { return this.plan.edge(w, h, tag ?? this.picks!.get(i)!); }

  holds() { return !!this.late && !this.claimed && this.late.on(); }
  holdsAhead() { return !this.claimed && !!this.late?.ahead?.(); }
  spare(e: Entry, blob: Blob, kind: OfferKind, w: number, h: number, low: number, cap: number, get: Image['get']) {
    if (!this.claimed) this.spares.push({ e, blob, kind, w, h, low, cap, get });
  }
  async shrink() {
    const list = this.spares.splice(0);
    if (!this.late || this.claimed || this.over || this.sealed) return;
    await Promise.all(list.map(async ({ e, blob, kind, w, h, low, cap, get }) => {
      const t = e.textures[0];
      if (!t || !e.open || e.users > 1 || staged.has(e) || typeof (t.source.data as Pic).close !== 'function') return;
      this.late!.offer({ key: e, blob, kind, width: w, height: h, inner: false });
      let d: Decoded;
      try { d = await get(low); } catch { return; }
      if (this.claimed || this.over || this.sealed || !e.open || e.users > 1 || isTex(d) || typeof (t.source.data as Pic).close !== 'function') { close(picOf(d)); return; }
      const im = this.adopt(e, t.source.data as ImageBitmap, low, cap, true, get);
      im.whole = { width: w, height: h }; im.lent = im.held = true; im.aside = 'wait';
      this.bySource.set(t.source, im);
      this.put(im, d, false);
    }));
  }
  settleHeld() {
    this.claimed = true; this.spares = [];
    let any = false;
    for (const im of this.list) if (im.held) { im.held = false; if (im.aside === 'wait') { im.aside = undefined; any = true; } }
    if (any) this.again();
  }
  bound() { this.awaited.hurry(); }

  adopt(e: Entry, d: Decoded, low: number, full: number, big: boolean, get: Image['get']) {
    const im: Image = { e, low, full, whole: picOf(d), get, data: picOf(d), big, more: [], gone: false, again: () => get(im.big || im.gone || im.leaving ? full : low) as Promise<ImageBitmap> };
    staged.set(e, { s: this, im }); watching++;
    this.list.push(im);
    void e.ready.then((t) => { if (!im.gone) this.bySource.set(t.source, im); }, () => {});
    return im;
  }

  async bind(root: THREE.Object3D, starts: (o: THREE.Object3D) => boolean) {
    if (!this.list.length) return;
    await Promise.all(this.list.map((im) => im.e.ready.catch(() => null)));
    const used = new Set<Image>(), out = new Set<Image>();
    const walk = (o: THREE.Object3D, off: boolean) => {
      if (off && starts(o)) off = false;
      for (const c of o.children) walk(c, off);
      const m = (o as THREE.Mesh).material;
      if (!m) return;
      for (const mat of [m].flat()) for (const v of Object.values(mat)) {
        const t = v as THREE.Texture | null, im = t?.isTexture ? this.bySource.get(t.source) : undefined;
        if (!im) continue;
        (off && !im.lent ? out : used).add(im);
        if (!im.e.textures.includes(t!) && !im.more.includes(t!)) im.more.push(t!);
      }
    };
    walk(root, true);
    await Promise.all(this.list.filter((im) => out.has(im) || !used.has(im)).map((im) => this.leave(im)));
    void this.run();
  }

  want(full: boolean, rush = false, spare = false): Promise<void> {
    const grew = full && !this.full;
    this.full = full;
    if (this.awaited.engaged && !hidden()) rush = false;
    if (!full) for (const im of this.list) if (im.lent && im.aside === 'wait' && !im.held) im.aside = undefined;
    if (rush) { this.rush = true; this.pacer.hurry(); }
    this.brisk = full && !spare; this.pacer.brisk = this.brisk;
    if (grew && spare && !rush) this.standIns?.begin();
    else if (!spare || rush) {
      if (full && this.standIns?.press) this.standIns.press(rush); else this.undefer();
      if (this.work && this.list.some((im) => this.due(im))) return this.work.then(() => this.run());
    }
    return this.run();
  }

  serve(s: StandIns | null) { this.standIns = s; if (!s) { this.undefer(); void this.run(); } }
  has(source: object) { const im = this.bySource.get(source); return !!im && !im.leaving; }
  defer(source: object) {
    const im = this.bySource.get(source);
    if (im?.held && !im.leaving) { im.held = false; return true; }
    if (!im || im.big || im.leaving || im.aside) return false;
    im.aside = 'wait';
    return true;
  }
  deferred(source: object) { return this.bySource.get(source)?.aside === 'wait'; }
  small(source: object) { const im = this.bySource.get(source); return !!im && !im.big && !im.leaving && im.aside !== 'covered'; }
  reside(list: Iterable<THREE.Texture>) { for (const t of list) if (this.bySource.has(t.source)) this.eager.add(t); }
  cover(source: object) { const im = this.bySource.get(source); if (im) im.aside = 'covered'; }
  undefer(source?: object) {
    let any = false;
    for (const im of source ? [this.bySource.get(source)] : this.list) if (im?.aside === 'wait' && (source || !im.held)) { im.aside = undefined; im.held = false; any = true; }
    if (any) this.again();
  }
  recheck() {
    let any = false;
    for (const im of this.list) if (im.aside === 'covered' && !im.big && this.up(im).length) { im.aside = undefined; any = true; }
    if (any) this.again();
  }
  private again() { void (this.work ? this.work.then(() => this.run()) : this.run()); }
  uncover(source: object) { const im = this.bySource.get(source); if (im?.aside === 'covered') im.aside = undefined; }

  leave(im: Image): Promise<void> {
    return (im.leaving ??= (async () => {
      if (!im.big) {
        try {
          const d = await im.get(im.full);
          if (this.owns(im)) this.put(im, d, true); else close(picOf(d));
        } catch (err) { console.warn('[images] cannot restore', err); }
      }
      this.forget(im);
    })());
  }

  async showWhole(f: () => unknown) {
    const hidden = this.list.filter((im) => !im.big && !im.leaving && this.owns(im) && typeof im.data.close === 'function').map((im) => ({ im, src: im.e.textures[0].source }));
    for (const { im, src } of hidden) src.data = im.whole as Any;
    try { return (await f()) ?? null; } finally {
      for (const { im, src } of hidden) if (src.data === im.whole) { src.data = im.data as Any; if (!im.e.open) close(im.data); }
    }
  }

  handOver() { this.sealed = true; return Promise.all(this.list.map((im) => this.leave(im))); }

  stop() {
    this.over = true; this.spares = []; this.awaited.dropped = true; this.awaited.hurry(); this.standIns = null; this.eager.clear(); this.pacer.hurry();
    for (const im of [...this.list]) {
      if (!im.leaving) this.forget(im);
    }
  }

  private forget(im: Image) {
    if (im.gone) return;
    im.gone = true;
    staged.delete(im.e); watching--;
    this.list = this.list.filter((q) => q !== im);
    for (const [s, q] of this.bySource) if (q === im) this.bySource.delete(s);
  }

  private owns(im: Image) {
    const t = im.e.textures[0];
    return im.e.open && !!t && (t.source.data === im.data || !!codec!.intact?.(im.e));
  }

  private due(im: Image) {
    if (im.lent) return !im.big && !im.leaving && !im.aside;
    if (im.big === this.full || im.leaving || im.aside) return false;
    return this.full || !codec?.shelved?.(im.e.textures[0]?.source);
  }

  private run(): Promise<void> {
    if (this.work) return this.work;
    if (this.over || !this.list.some((im) => this.due(im))) { this.rush = false; return Promise.resolve(); }
    const t0 = performance.now();
    this.pacer = new Preload(this.rush); this.pacer.brisk = this.brisk;
    this.work = (async () => {
      await null;
      const failed = new Set<Image>();
      for (;;) {
        const goal = this.full || this.list.some((im) => im.lent && this.due(im) && !failed.has(im)), todo = this.list.filter((im) => this.due(im) && !failed.has(im) && im.big !== goal), was = this.full;
        if (!todo.length || this.over) break;
        this.strays = this.findStrays();
        const seen = new Set(todo.filter((im) => this.up(im).length));
        todo.sort((a, b) => +seen.has(b) - +seen.has(a));
        const lane = async (k: number) => {
          while (was === this.full && !this.over) {
            if (k >= LANES && !this.rush) { if (!todo.length) return; await sleep(16); continue; }
            const im = todo.shift();
            if (!im) return;
            if (im.gone || im.leaving || im.aside) continue;
            try {
              const d = await im.get(goal ? im.full : im.low);
              const land = () => {
                if (im.gone || (goal !== this.full && !im.lent) || !this.due(im)) { close(picOf(d)); return; }
                if (!this.owns(im)) { close(picOf(d)); this.forget(im); return; }
                this.put(im, d, goal);
              };
              if (this.awaited.engaged && !this.rush && (this.up(im).length || (goal && this.wanted(im).length))) await this.awaited.run(land, this.cost(d));
              else if (!this.rush && (this.up(im).length || (goal && this.wanted(im).length))) await this.pacer.run(land, this.cost(d)); else land();
            } catch (err) { failed.add(im); im.failed = true; console.warn('[images] cannot resize', err); }
          }
        };
        await Promise.all(Array.from({ length: Math.min(todo.length, RUSH) }, (_, k) => lane(k)));
      }
      this.strays = null;
      this.took = performance.now() - t0;
    })().finally(() => { this.work = null; this.rush = false; });
    return this.work;
  }

  private findStrays() {
    const out = new Map<object, THREE.Texture[]>(), all = this.T?._tracked as Set<WeakRef<THREE.Texture>> | undefined;
    if (all) for (const ref of all) {
      const t = ref.deref() as THREE.Texture | undefined, im = t?.isTexture ? this.bySource.get(t.source) : undefined;
      if (!im || im.e.textures.includes(t!)) continue;
      const l = out.get(t!.source);
      if (l) l.push(t!); else out.set(t!.source, [t!]);
    }
    return out;
  }
  private users(im: Image) {
    const stray = this.strays?.get(im.e.textures[0]?.source);
    return im.more.length || stray ? [...new Set([...im.e.textures, ...im.more, ...(stray ?? [])])] : im.e.textures;
  }
  private up(im: Image) { return this.T ? this.users(im).filter((t) => resident(this.T, t)) : []; }
  private wanted(im: Image) { return this.T && this.eager.size ? this.users(im).filter((t) => this.eager.has(t)) : []; }
  private cost(d: Decoded) {
    const mips = mipsOf(d) as unknown as { data: Uint8Array }[] | null;
    return mips ? mips.reduce((n, m) => n + m.data.byteLength, 0) : picOf(d).width * picOf(d).height * 4;
  }
  private put(im: Image, d: Decoded, big: boolean) {
    const src = im.e.textures[0].source, users = this.users(im).filter((t) => t.source === src), up = big && this.eager.size ? [...new Set([...this.up(im), ...this.wanted(im)])] : this.up(im), old = im.data, mips = mipsOf(d);
    im.data = picOf(d); im.big = big; im.failed = false;
    let done: (() => void) | undefined;
    const swap = () => {
      for (const t of users) t.dispose();
      if (codec!.refill && !mips && typeof im.data.close === 'function') done = codec!.refill(im.e, im.data as ImageBitmap, im.again);
      else { src.data = im.data as Any; if (old !== im.data) close(old); }
    };
    if (codec!.renew && !mips) codec!.renew(src, im.data.width, im.data.height, swap); else swap();
    for (const t of users) { if (mips) t.mipmaps = mips; t.needsUpdate = true; }
    for (const t of up) if (t.source === src) try { this.r.initTexture(t); } catch (err) { console.warn('[images] cannot upload', err); }
    done?.();
    if (im.lent && big && !im.leaving) this.forget(im);
  }
}
