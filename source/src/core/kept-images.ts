


import { compressKept, isBlocks, onMoved, shareBlocks } from './slim/compress-share.ts';
import type * as THREE from 'three/webgpu';
import { ImageHold, restImages, retainImages, sharedEntry } from './shared-images.ts';


type Any = any;
type Source = THREE.Texture['source'];
type Entry = NonNullable<ReturnType<typeof sharedEntry>>;
export type Again = () => Promise<ImageBitmap>;

interface Pixels {
  resting: boolean;
  idle(): boolean;
  rest(): void;
  wake(): Promise<void>;
  end(): void;
}

interface Kept {
  source: Source;
  px: Pixels;
  owners: number;
  bytes: number; width: number; height: number;
  on: Map<Any, WeakRef<THREE.Texture>>;
  spared: Any;
  late: { t: THREE.Texture; gpu: Any }[];
  waking: Promise<void> | null;
  due: boolean;
  done: boolean;
  odd: boolean;
  shelved: number;
  readers: number;
}

export const keptStats = { bytes: 0, copies: 0, wakes: 0, late: 0 };

const remakes = new WeakMap<object, Again>();
const kept = new WeakMap<object, Kept>();
const byTexture = new WeakMap<object, { k: Kept; gpu: Any }>();
let be: Any = null, upload: (t: THREE.Texture, o: object) => void;

const live = (d: Any) => !!d && typeof d.close === 'function' && d.width > 0 && !d.data;
const idle = (k: Kept) => k.px.idle();

export function rememberImage(source: object, again: Again) { remakes.set(source, again); }
export const remakeOf = (source: object): Again | undefined => remakes.get(source) ?? sharedEntry(source)?.again;

export function remakeSmall(source: object, o: ImageBitmapOptions): Again | undefined {
  const full = remakeOf(source);
  return full && (async () => {
    const b = await full();
    try { return await createImageBitmap(b, o); } finally { b.close(); }
  });
}

function ownPixels(source: Source, again: Again): Pixels {
  let stand: { width: number; height: number } | null = null, coming: Promise<void> | null = null, ended = false;
  const px: Pixels = {
    resting: false,
    idle: () => !!stand && source.data === (stand as Any),
    rest() {
      px.resting = true;
      const d = source.data as Any;
      if (stand || ended || !live(d)) return;
      source.data = (stand = { width: d.width, height: d.height }) as Any;
      d.close();
    },
    wake() {
      px.resting = false;
      if (!stand || ended) return Promise.resolve();
      return (coming ??= again().then((b) => {
        coming = null;
        if (ended || px.resting) { b.close(); return; }
        source.data = b as Any; stand = null;
      }, (err) => { coming = null; throw err; }));
    },
    end() {
      ended = true;
      if (stand) stand.width = stand.height = 0;
      remakes.delete(source);
    },
  };
  return px;
}

function sharedPixels(source: Source, e: Entry): Pixels {
  const hold = new ImageHold(true);
  hold.along = true;
  hold.keep(e);
  const px: Pixels = {
    resting: false,
    idle: () => !!e.idle && source.data === (e.idle as Any),
    rest() { px.resting = true; void hold.rest([]); },
    wake() { px.resting = false; return hold.rest([source]); },
    end() { hold.release(); },
  };
  return px;
}

const plain = (t: Any) => !t.flipY && !t.premultiplyAlpha && !t.mipmaps?.length && !t.images && !t.isCompressedTexture && !t.isDataTexture && !t.isCubeTexture
  && !t.isRenderTargetTexture && !t.onUpdate && t.source.dataReady !== false;

function storage(t: THREE.Texture, k: Kept): Any {
  const d = be.has(t) ? be.get(t) : null, g = d?.texture, desc = d?.textureDescriptorGPU;
  if (!g || !desc || desc.mipLevelCount === undefined || !/^rgba8unorm/.test(desc.format)) return null;
  return desc.size.width === k.width && desc.size.height === k.height ? g : null;
}

function donor(k: Kept, not?: Any): Any {
  for (const [g, ref] of k.on) {
    const t = ref.deref();
    if (!t || !be.has(t) || be.get(t).texture !== g) { k.on.delete(g); continue; }
    if (g !== not) return g;
  }
  return k.spared;
}

function copy(k: Kept, from: Any, to: Any) {
  if (from === to) return;
  const enc = be.device.createCommandEncoder();
  enc.copyTextureToTexture({ texture: from }, { texture: to }, [k.width, k.height, 1]);
  be.device.queue.submit([enc.finish()]);
  keptStats.copies++;
}

function moved(t: THREE.Texture, from: Any, to: Any) {
  const at = byTexture.get(t);
  if (!at || at.gpu !== from) return;
  at.k.on.delete(from);
  track(at.k, t, to);
}

function unspare(k: Kept) { k.spared?.destroy(); k.spared = null; }

function track(k: Kept, t: THREE.Texture, g: Any) {
  if (k.on.has(g)) return;
  k.on.set(g, new WeakRef(t));
  byTexture.set(t, { k, gpu: g });
}

function rest(k: Kept) {
  if (k.px.resting) return;
  k.px.rest();
  keptStats.bytes += k.bytes;
}

function wake(k: Kept): Promise<void> {
  if (k.px.resting) { keptStats.bytes -= k.bytes; keptStats.wakes++; }
  const p = k.px.wake();
  if (k.waking) return k.waking;
  return (k.waking = p.then(() => {
    k.waking = null;
    if (k.done) return;
    for (const { t, gpu } of k.late.splice(0)) {
      if (!be.has(t) || be.get(t).texture !== gpu) continue;
      upload(t, { image: k.source.data, width: k.width, height: k.height, depth: 1 });
      if (t.generateMipmaps) be.generateMipmaps(t);
    }
    settle(k);
  }, (err) => {
    k.waking = null;
    console.warn('[images] could not decode again', err);
    throw err;
  }));
}

function settle(k: Kept) {
  k.due = false;
  if (k.done || k.waking || k.late.length) return;
  const g = donor(k);
  if (((g && g !== k.spared) || k.shelved > 0) && !k.odd && !k.readers) { unspare(k); rest(k); return; }
  if (k.px.resting || idle(k)) void wake(k).catch(() => {});
  else unspare(k);
}
const soon = (k: Kept) => { if (!k.due) { k.due = true; queueMicrotask(() => settle(k)); } };

export const watchingImages = () => !!be;

export function watchImages(renderer: unknown): boolean {
  const r = renderer as Any, b = r?.backend;
  if (be) return be === b;
  if (!b?.isWebGPUBackend || !b.device || !b.has || !b.get || typeof b.updateTexture !== 'function' || typeof b.destroyTexture !== 'function' || typeof b.generateMipmaps !== 'function' || !r._textures?.has) return false;
  be = b;
  onMoved(moved);
  const up = b.updateTexture, down = b.destroyTexture;
  upload = (t, o) => up.call(b, t, o);
  b.updateTexture = function (t: Any, o: Any) {
    const k = kept.get(t.source);
    if (!k) return up.call(this, t, o);
    const d = k.source.data as Any;
    if (!idle(k)) {
      const out = up.call(this, t, o);
      const g = live(d) && plain(t) ? storage(t, k) : null;
      if (g) { track(k, t, g); soon(k); } else if (live(d)) { k.odd = true; soon(k); }
      return out;
    }
    const g = storage(t, k), from = g && plain(t) ? (k.on.has(g) ? g : donor(k, g)) : null;
    const now = from && from !== g && isBlocks(from) ? shareBlocks(from, t) : g;
    if (from && now) {
      if (now === g && !isBlocks(from)) copy(k, from, g); else if (from !== g) keptStats.copies++;
      b.get(t).version = t.version;
      track(k, t, now);
      unspare(k);
      return;
    }
    keptStats.late++;
    const raw = b.has(t) ? b.get(t).texture : null;
    if (raw) k.late.push({ t, gpu: raw });
    if (!plain(t) || !g) k.odd = true;
    void wake(k).catch(() => {});
  };
  b.destroyTexture = function (t: Any, isDefault = false) {
    const at = isDefault ? undefined : byTexture.get(t);
    if (!at) return down.call(this, t, isDefault);
    byTexture.delete(t);
    const { k, gpu } = at;
    k.on.delete(gpu);
    if (k.done || donor(k)) return down.call(this, t, isDefault);
    if (k.px.resting || idle(k)) {
      k.spared = gpu;
      soon(k);
      return down.call(this, t, true);
    }
    return down.call(this, t, isDefault);
  };
  return true;
}

export function renewKept(source: object, w: number, h: number, swap: () => void) {
  const k = kept.get(source);
  if (!k) return swap();
  k.done = true;
  const rested = k.px.resting;
  if (rested) keptStats.bytes -= k.bytes;
  k.width = w; k.height = h; k.bytes = w * h * 4;
  k.late.length = 0; k.odd = false;
  unspare(k);
  try { swap(); } finally {
    k.done = false;
    if (rested) k.px.wake().catch(() => {});
    for (const [g, ref] of k.on) { const t = ref.deref(); if (!t || !be.has(t) || be.get(t).texture !== g) k.on.delete(g); }
    if (k.shelved > 0) soon(k);
  }
}

function adopt(t: THREE.Texture): Kept | null {
  const have = kept.get(t.source);
  if (have) return have;
  const d = t.source.data as Any;
  if (!live(d) || !plain(t)) return null;
  const e = sharedEntry(t.source), again = remakes.get(t.source);
  if (e ? !e.again || e.textures[0]?.source !== t.source || e.textures.some((u, i) => i > 0 && !plain(u)) : !again) return null;
  const k: Kept = {
    source: t.source, px: e ? sharedPixels(t.source, e) : ownPixels(t.source, again!), owners: 0, bytes: d.width * d.height * 4, width: d.width, height: d.height,
    on: new Map(), spared: null, late: [], waking: null, due: false, done: false, odd: false, shelved: 0, readers: 0,
  };
  kept.set(t.source, k);
  if (e) for (const u of e.textures) if (u.source === t.source) notice(k, u);
  return k;
}

function notice(k: Kept, t: THREE.Texture) {
  const g = plain(t) && byTexture.get(t) === undefined ? storage(t, k) : null;
  if (g && be.get(t).version > 0) track(k, t, g);
}

export function keepOnGpu(list: Iterable<THREE.Texture | null | undefined>): () => void {
  if (!be) return () => {};
  const mine = new Set<Kept>();
  for (const t of list) {
    if (!t?.isTexture || !t.source) continue;
    const k = adopt(t);
    if (!k) continue;
    notice(k, t);
    if (mine.has(k)) continue;
    mine.add(k); k.owners++;
    if (k.on.size) soon(k);
  }
  return () => {
    for (const k of mine) {
      if (--k.owners > 0) continue;
      k.done = true;
      if (k.px.resting) keptStats.bytes -= k.bytes;
      kept.delete(k.source);
      k.on.clear(); k.late.length = 0;
      unspare(k);
      k.px.end();
    }
    mine.clear();
  };
}

export function shelveImage(source: object): () => void {
  const k = kept.get(source);
  if (!k) return () => {};
  k.shelved++;
  soon(k);
  let on = true;
  return () => { if (on) { on = false; k.shelved--; if (!k.done) soon(k); } };
}

export async function readKept(source: object): Promise<() => void> {
  const k = kept.get(source);
  if (!k) return () => {};
  k.readers++;
  let on = true;
  const done = () => { if (on) { on = false; k.readers--; if (!k.done) soon(k); } };
  try { await wake(k); } catch (err) { done(); throw err; }
  return done;
}

export function uploadable(t: THREE.Texture) {
  const k = kept.get(t.source);
  return k ? !k.shelved && (!idle(k) || (plain(t) && !!donor(k))) : live(t.source.data);
}

export const isShelved = (source: object) => { const k = kept.get(source); return !!k && k.shelved > 0 && !donor(k); };

export function retainOnGpu(list: Iterable<THREE.Texture>, others: Iterable<unknown> = []): () => void {
  const all = [...list], end = keepOnGpu(all);
  compressKept(all);
  const letGo = retainImages([...all, ...others].filter((x) => !kept.has(((x as THREE.Texture | null)?.isTexture ? (x as THREE.Texture).source : x) as object)));
  return () => { end(); letGo(); };
}


type Model = { scene: THREE.Object3D; parser?: { associations?: Map<unknown, unknown> } };

function texturesOf(g: Model) {
  const out = new Set<THREE.Texture>(), seen = new Set<object>();
  const add = (x: Any) => {
    if (x?.isTexture) out.add(x);
    else if (x?.isMaterial && !seen.has(x)) { seen.add(x); for (const v of Object.values(x)) if ((v as Any)?.isTexture) out.add(v as THREE.Texture); }
  };
  g.scene.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (Array.isArray(m)) m.forEach(add); else add(m);
  });
  g.parser?.associations?.forEach((_, x: Any) => { if (x?.isTexture) out.add(x); });
  return out;
}

export function keepModelOnGpu(g: Model, list?: Iterable<THREE.Texture>): () => void {
  if (!be && !list) return () => {};
  const all = list ? [...list] : [...texturesOf(g)], end = keepOnGpu(all);
  void restImages(g, all.filter((t) => !kept.has(t.source))).catch(() => {});
  return end;
}
