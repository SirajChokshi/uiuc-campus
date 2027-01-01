

import { fitTexture, imageSize } from '../assets.ts';
import { handOverEarly, wantsEarly } from '../image-stream.ts';
import { resolveUri } from '../packs.ts';
import { DECODE_FIRST, withDecodePriority } from '../slim/decodes.ts';
import { notedSize } from '../slim/texpath-files.ts';
import { canPool, DecodePool, MOST, WORKERS, type Gate, type Ticket } from './walkin-read-pool.ts';


type Any = any;

export const readStats = { models: 0, early: 0, taken: 0, late: 0, unused: 0, fellBack: 0, ahead: 0, peak: 0 };

export const AHEAD = { bytes: 768 << 20 };

const SLOTS = ['normalTexture', 'occlusionTexture', 'emissiveTexture'], PBR = ['baseColorTexture', 'metallicRoughnessTexture'];

export function wornImages(path: string, g: Any): Set<string> {
  const out = new Set<string>(), used = new Set<number>(), seen = new Set<number>();
  const todo: number[] = (g.scenes ?? []).flatMap((s: Any) => s.nodes ?? []);
  while (todo.length) {
    const n = todo.pop()!, node = g.nodes?.[n];
    if (!node || seen.has(n)) continue;
    seen.add(n);
    todo.push(...(node.children ?? []));
    if (node.mesh !== undefined) for (const p of g.meshes?.[node.mesh]?.primitives ?? []) if (p.material !== undefined) used.add(p.material);
  }
  const take = (ref: Any) => {
    const t = ref && g.textures?.[ref.index];
    if (!t || t.extensions) return;
    const uri = g.images?.[t.source]?.uri;
    if (typeof uri === 'string' && uri && !uri.startsWith('data:')) out.add(resolveUri(path, uri));
  };
  for (const i of used) {
    const m = g.materials?.[i];
    if (!m) continue;
    for (const k of PBR) take(m.pbrMetallicRoughness?.[k]);
    for (const k of SLOTS) take(m[k]);
  }
  return out;
}

export function optionsFor(size: readonly [number, number] | null | undefined, cap: number): { o: ImageBitmapOptions; bytes: number } | null {
  if (!size || !(size[0] > 0 && size[1] > 0)) return null;
  const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const [w, h] = fitTexture(size[0], size[1], cap);
  return { o: w !== size[0] || h !== size[1] ? { ...o, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' } : o, bytes: w * h * 4 };
}

interface Early { t: Ticket; size: number; bytes: number; done: number }
interface Reading { path: string; cap: number; hold: Any; load: object; want: Set<string> | null; early: Map<string, Early>; over: boolean; stop: () => void }

const installed = new WeakMap<object, DecodePool>();

export function hurryReads(assets: object, make?: (gate: Gate) => DecodePool): DecodePool | null {
  const had = installed.get(assets);
  if (had) return had;
  const A = assets as Any, P = A?.packs, D = A?.decodes;
  if (!P || !D || !A.images || typeof A.readGltf !== 'function' || typeof A.blob !== 'function' || typeof D.read !== 'function' || typeof D.first !== 'function' || typeof D.loader !== 'function' || typeof P.read !== 'function') return null;
  if (!make && !canPool()) return null;
  const gate: Gate = (f) => withDecodePriority(DECODE_FIRST, () => A.gate(f));
  const cores = globalThis.navigator?.hardwareConcurrency || 4;
  const pool = make ? make(gate) : new DecodePool(() => new Worker(new URL('./walkin-read-worker.ts', import.meta.url), { type: 'module' }), gate, cores >= 4 ? WORKERS : 1, MOST);
  installed.set(assets, pool);
  const bySignal = new Map<AbortSignal, Reading>(), byLoad = new Map<object, Reading>();
  const whose = new WeakMap<Blob, { r: Reading; path: string; signal?: AbortSignal }>();
  const keyOf = (r: Reading, path: string) => `${r.cap}|${P.repack?.edition(path) ?? path}`;

  let promised = 0;
  const discard = (t: Ticket) => { t.drop(); void t.img.then((i) => i?.close()); };
  const claim = (r: Reading, path: string) => {
    const e = r.early.get(path);
    if (e) { r.early.delete(path); promised -= e.bytes; readStats.ahead -= e.done; e.done = -1; }
    return e;
  };

  const begin = (r: Reading, path: string, bytes: ArrayBuffer) => {
    if (r.over || r.early.has(path) || r.hold.late || !pool.able || A.images.get(keyOf(r, path))) return;
    const how = optionsFor(imageSize(new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 65536))), r.cap);
    if (!how || promised + how.bytes > AHEAD.bytes) return;
    promised += how.bytes; readStats.early++;
    const e: Early = { t: pool.decode(new Blob([bytes]), how.o), size: bytes.byteLength, bytes: how.bytes, done: 0 };
    r.early.set(path, e);
    void e.t.img.then((i) => { if (i && e.done === 0) { e.done = how.bytes; readStats.ahead += e.done; readStats.peak = Math.max(readStats.peak, readStats.ahead); } });
  };

  const end = (r: Reading) => {
    if (r.over) return;
    r.over = true;
    r.hold.load.signal.removeEventListener('abort', r.stop);
    for (const path of [...r.early.keys()]) { readStats.unused++; discard(claim(r, path)!.t); }
    bySignal.delete(r.hold.load.signal); byLoad.delete(r.load);
  };

  const readGltf = A.readGltf;
  A.readGltf = function (path: string, cap: number, hold: Any, keeps: boolean, t: unknown, plan: unknown, ...rest: unknown[]) {
    const load = hold && !hold.late && !plan && /\.gltf$/i.test(path) && pool.able ? D.loader(hold) : null;
    if (load?.model?.category !== 'interiors') return readGltf.call(this, path, cap, hold, keeps, t, plan, ...rest);
    const r: Reading = { path, cap, hold, load, want: null, early: new Map(), over: false, stop: () => end(r) };
    readStats.models++;
    bySignal.set(hold.load.signal, r); byLoad.set(load, r);
    hold.load.signal.addEventListener('abort', r.stop, { once: true });
    return readGltf.call(this, path, cap, hold, keeps, t, plan, ...rest).finally(() => end(r));
  };

  const read = P.read;
  P.read = function (path: string, signal?: AbortSignal) {
    const r = signal && bySignal.size ? bySignal.get(signal) : undefined;
    if (!r) return read.call(this, path, signal);
    const mine = !!r.want?.has(path);
    const off = mine && !wantsEarly(path) ? handOverEarly([path]) : undefined;
    let p: Promise<ArrayBuffer>;
    try { p = read.call(this, path, signal); } finally { off?.(); }
    return p.then((b) => {
      try {
        if (path === r.path) r.want ??= wornImages(r.path, JSON.parse(new TextDecoder().decode(b))); else if (mine) begin(r, path, b);
      } catch {   }
      return b;
    });
  };

  let asking: string | null = null;
  const blob = A.blob;
  A.blob = function (path: string, ...rest: unknown[]) { asking = path; return blob.call(this, path, ...rest); };
  const dread = D.read;
  D.read = function (load: object | null, get: (s?: AbortSignal) => Promise<Blob>, signal?: AbortSignal) {
    const r = load && byLoad.size ? byLoad.get(load) : undefined;
    if (!r) return dread.call(this, load, get, signal);
    asking = null;
    const p: Promise<Blob> = dread.call(this, load, get, signal), path = asking as string | null;
    asking = null;
    return path === null ? p : p.then((b) => { whose.set(b, { r, path, signal }); return b; });
  };

  const first = D.first;
  D.first = function (b: Blob): Gate {
    const usual: Gate = first.call(this, b), at = whose.get(b);
    if (!at) return usual;
    whose.delete(b);
    const { r, path, signal } = at, e = claim(r, path);
    const how = optionsFor(notedSize(b), r.cap);
    if (e && (e.size !== b.size || signal?.aborted)) discard(e.t);
    const mine = e && e.size === b.size && !signal?.aborted ? e.t : null;
    if (signal?.aborted || (!mine && (!how || !pool.able))) return usual;
    return async <T>(f: () => Promise<T>) => {
      if (mine) readStats.taken++; else readStats.late++;
      const t = mine ?? pool.decode(b, how!.o);
      signal?.addEventListener('abort', t.drop, { once: true });
      const img = await t.img;
      signal?.removeEventListener('abort', t.drop);
      if (img && !signal?.aborted) return img as T;
      img?.close();
      if (!signal?.aborted) readStats.fellBack++;
      return usual(f);
    };
  };

  const run = D.run;
  if (typeof run === 'function') D.run = function (f: () => Promise<unknown>, img: Any, again: boolean, ...rest: unknown[]) {
    const file = again && img?.late && img.loads[0]?.model?.category === 'interiors' ? img.cached?.file : undefined;
    if (!file || !pool.able) return run.call(this, f, img, again, ...rest);
    const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
    if (file.scaled) Object.assign(o, { resizeWidth: file.width, resizeHeight: file.height, resizeQuality: 'high' });
    readStats.late++;
    return pool.decode(file.blob, o).img.then((i) => { if (i) return i; readStats.fellBack++; return run.call(this, f, img, again, ...rest); });
  };
  return pool;
}
