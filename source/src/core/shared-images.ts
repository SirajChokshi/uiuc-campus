import * as THREE from 'three/webgpu';
import type { LateImage } from './late-image.ts';
import { SharedLoad } from './net.ts';
import { unstage, unstageAll } from './staged-images.ts';

type Again = () => Promise<ImageBitmap>;
type Offer = (f: Again, file?: LateImage) => void;
interface Resting { width: number; height: number }
export type Rests = boolean | 'late';
interface Shared {
  key: string; ready: Promise<THREE.Texture>; users: number; open: boolean; all: Map<string, Shared>;
  readonly textures: THREE.Texture[];
  own: THREE.Texture[];
  loose?: Loose[];
  stop: AbortController;
  again?: Again;
  file?: LateImage;
  pins: number;
  idle: Resting | null;
  waking: Promise<void> | null;
  fills?: number;
  along?: number;
}

const byImage = new WeakMap<object, Shared>();
const byModel = new WeakMap<object, ImageHold>();
export const sharedEntry = (x: object) => byImage.get(x);

function drop(e: Shared) {
  if (--e.users > 0 || !e.open) return;
  e.open = false;
  e.all.delete(e.key);
  e.again = undefined; e.file = undefined;
  if (e.own.length) free(e); else { e.stop.abort(); e.ready.then(() => free(e), () => {}); }
}

type Listening = THREE.Texture & { _listeners?: { dispose?: unknown[] }; addEventListener: (type: string, f: unknown) => void; removeEventListener: (type: string, f: unknown) => void };
const uploaded = (t: THREE.Texture) => !!(t as Listening)._listeners?.dispose?.length;

interface Loose { ref: WeakRef<THREE.Texture>; held?: THREE.Texture }
const looseOf = new WeakMap<THREE.Texture, Loose>();
const follow = (t: THREE.Texture) => { const l = looseOf.get(t); if (l) l.held = uploaded(t) ? t : undefined; };
function listen(this: THREE.Texture, type: string, f: unknown) { (THREE.Texture.prototype as Listening).addEventListener.call(this, type, f); if (type === 'dispose') follow(this); }
function unlisten(this: THREE.Texture, type: string, f: unknown) { (THREE.Texture.prototype as Listening).removeEventListener.call(this, type, f); if (type === 'dispose') follow(this); }

function loosen(e: Shared, t: THREE.Texture) {
  const i = e.own.indexOf(t);
  if (i < 1) return;
  e.own.splice(i, 1);
  const l: Loose = { ref: new WeakRef(t) }, x = t as Listening;
  looseOf.set(t, l);
  x.addEventListener = listen; x.removeEventListener = unlisten;
  follow(t);
  const L = (e.loose ??= []);
  if (L.length >= 16 && (L.length & (L.length - 1)) === 0) e.loose = L.filter((q) => q.ref.deref());
  e.loose!.push(l);
}

function listed(e: Shared) {
  if (!e.loose?.length) return e.own;
  const all = e.own.slice();
  for (const l of e.loose) { const t = l.ref.deref(); if (t) all.push(t); }
  return all;
}

function free(e: Shared) {
  const img = e.own[0].image as ImageBitmap;
  for (const t of e.textures) t.dispose();
  e.own = []; e.loose = undefined;
  if (e.idle) e.idle.width = e.idle.height = 0; else img.close();
}

const sourceOf = (e: Shared) => e.own[0]?.source;

function sleep(e: Shared) {
  const s = sourceOf(e), img = s?.data as ImageBitmap | undefined;
  if (!s || !img || !e.open || !e.again || e.pins > 0 || e.idle || !img.width) return;
  e.idle = { width: img.width, height: img.height };
  byImage.set(e.idle, e);
  s.data = e.idle;
  img.close();
}

function wake(e: Shared): Promise<void> {
  if (e.waking) return e.waking;
  if (!e.idle || !e.open || !e.again) return Promise.resolve();
  const n = e.fills;
  return (e.waking = e.again().then((img) => {
    if (e.fills !== n) { img.close(); return; }
    e.waking = null;
    const s = sourceOf(e);
    if (!e.open || !s) { img.close(); return; }
    byImage.set(img, e);
    s.data = img; e.idle = null;
    sleep(e);
  }, (err) => { if (e.fills !== n) return; e.waking = null; throw err; }));
}

function unpin(e: Shared) { if (--e.pins === 0) sleep(e); }

export const intact = (e: Shared) => { const d = e.own[0]?.source.data; return !!e.again && !!d && byImage.get(d) === e; };

export function refillImage(e: Shared, img: ImageBitmap, again: Again) {
  const s = sourceOf(e)!, old = s.data as ImageBitmap;
  e.fills = (e.fills ?? 0) + 1; e.waking = null;
  e.again = e.again && again; e.file = undefined;
  byImage.set(img, e);
  s.data = img; e.idle = null;
  if (old !== img) old.close?.();
  e.pins++;
  return () => unpin(e);
}

export class SharedImages {
  private all = new Map<string, Shared>();
  get size() { return this.all.size; }
  get(key: string) { return this.all.get(key); }

  obtain(key: string, decode: (signal: AbortSignal, again: Offer) => Promise<ImageBitmap | LateImage>) {
    const have = this.all.get(key);
    if (have) return have;
    const stop = new AbortController();
    const offer: { again?: Again; file?: LateImage } = {};
    const ready = decode(stop.signal, (f, file) => { offer.again = f; offer.file = file; }).then((got) => {
      if (e.open) { e.again = offer.again; e.file = offer.file; }
      let img: ImageBitmap | Resting;
      if ('blob' in got) { img = e.idle = { width: got.width, height: got.height }; if (e.open) e.file = got; }
      else img = got;
      const t = new THREE.Texture(img as ImageBitmap);
      t.needsUpdate = true;
      byImage.set(t.source, e); byImage.set(img, e);
      e.own.push(t);
      return t;
    });
    const e: Shared = { key, ready, users: 0, open: true, all: this.all, own: [], get textures() { return listed(this); }, stop, pins: 0, idle: null, waking: null };
    this.all.set(key, e);
    ready.catch(() => { if (e.open) { e.open = false; this.all.delete(key); } });
    return e;
  }
}

export class ImageHold {
  private held = new Set<Shared>();
  private pinned = new Set<Shared>();
  private copies?: [Shared, THREE.Texture][];
  private joined = false;
  private shared?: Promise<unknown>;
  rests: boolean;
  readonly load = new SharedLoad();

  late: boolean;

  constructor(rests: Rests = false) { this.rests = !!rests; this.late = rests === 'late'; }

  along = false;

  keep(e: Shared) {
    if (!e.open || this.held.has(e)) return;
    this.held.add(e);
    if (this.along) e.along = (e.along ?? 0) + 1;
    else if (e.users > (e.along ?? 0)) void unstage(e);
    e.users++;
    if (!this.late) this.pin(e);
  }

  private pin(e: Shared) {
    if (this.pinned.has(e)) return;
    this.pinned.add(e); e.pins++;
  }

  async texture(e: Shared) {
    this.keep(e);
    const first = await e.ready;
    if (e.users - (e.along ?? 0) > 1) await unstage(e);
    if (this.pinned.has(e) && e.idle) await wake(e);
    const t = first.clone();
    e.own.push(t);
    if (!e.open) return t;
    if (this.held.has(e)) (this.copies ??= []).push([e, t]); else loosen(e, t);
    return t;
  }

  attach(model: object) {
    if (!this.rests) return;
    byModel.set(model, this);
    const parser = (model as { parser?: object }).parser;
    if (parser) byModel.set(parser, this);
  }

  share<T>(load: Promise<T>, fail: (err: unknown) => T): Promise<T> {
    if (!this.joined) { this.joined = true; return load; }
    const whole = unstageAll(this);
    if (!this.shared && !this.rests && !whole) return load;
    this.rests = this.late = false;
    for (const e of this.held) this.pin(e);
    return (this.shared ??= load.then(async (g) => { await whole; await Promise.all([...this.held].map((e) => wake(e))); return g; }).catch(fail)) as Promise<T>;
  }

  async rest(keep: object[]) {
    const want = new Set(keep.map((k) => byImage.get(k)));
    for (const e of this.held) if (want.has(e)) this.pin(e);
    for (const e of this.held) if (this.rests && !want.has(e) && this.pinned.delete(e)) unpin(e);
    await Promise.all([...this.pinned].map((e) => wake(e)));
  }

  release() {
    if (this.copies) { for (const [e, t] of this.copies) if (e.open) loosen(e, t); this.copies = undefined; }
    for (const e of this.held) {
      if (this.along) e.along!--;
      drop(e);
      if (this.pinned.has(e)) unpin(e);
    }
    this.held.clear(); this.pinned.clear();
  }
}

export function retainImages(list: Iterable<unknown>) {
  const hold = new ImageHold();
  for (const x of list) {
    if (!x || typeof x !== 'object') continue;
    const e = byImage.get((x as THREE.Texture).isTexture ? (x as THREE.Texture).source : x);
    if (e) hold.keep(e);
  }
  return () => hold.release();
}

export function isResting(source: object) {
  const e = byImage.get(source);
  return !!e?.idle && e.open && !!e.again;
}

export function lateImage(source: object): LateImage | undefined {
  return isResting(source) ? byImage.get(source)!.file : undefined;
}

export async function withPixels<T>(source: object, image: ImageBitmap, use: (img: ImageBitmap) => Promise<T> | T): Promise<T> {
  const e = byImage.get(source);
  if (!e) return use(image);
  e.pins++;
  try {
    await wake(e);
    const s = sourceOf(e);
    if (!s) throw new Error('image was released');
    return await use(s.data as ImageBitmap);
  } finally { unpin(e); }
}

export async function restImages(model: object, keep: Iterable<unknown>) {
  const hold = byModel.get(model) ?? byModel.get((model as { parser?: object }).parser!);
  if (hold) await hold.rest([...keep].filter((k): k is object => !!k).map((k) => ((k as THREE.Texture).isTexture ? (k as THREE.Texture).source : k)));
}
