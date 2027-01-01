
import type * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import { restImages, type Rests } from '../../core/shared-images.ts';
import { sourcesOf, type Model } from './climb/cut-build-once.ts';

export type Got = { scene: THREE.Object3D; parser?: unknown };
type Gltf = (id: string, lod?: number, signal?: AbortSignal, rests?: Rests) => Promise<Got | null>;
interface Library { gltf?: Gltf; get?(id: string): AssetEntry | undefined }

export interface Taker { piece<T>(a: Pick<AssetEntry, 'id' | 'category'>, ask: (rests?: 'late') => Promise<T>): Promise<T> }

interface Split { late(): boolean; swapped(material: string): boolean }

const fetched = new WeakMap<object, Split>();
const keyOf = (g: Got) => (g.parser ?? g) as object;

interface Watch { splits: Map<string, Split>; now: string | null }
const watched = new WeakMap<object, Watch>();

function watch(lib: Library | undefined): Watch | null {
  if (!lib || typeof lib.gltf !== 'function') return null;
  let w = watched.get(lib);
  if (w) return w;
  const W: Watch = (w = { splits: new Map(), now: null }), gltf = lib.gltf;
  lib.gltf = function (this: Library, id, lod, signal, rests) {
    if (rests !== undefined) return gltf.call(this, id, lod, signal, rests);
    if (W.now === id) { W.now = null; return gltf.call(this, id, lod, signal, 'late'); }
    const cut = W.splits.size ? id.indexOf('#') : -1, s = cut > 0 ? W.splits.get(id.slice(0, cut)) : undefined;
    if (!s || !s.late()) return gltf.apply(this, arguments as unknown as Parameters<Gltf>);
    return gltf.call(this, id, lod, signal, 'late').then((g) => { if (g) fetched.set(keyOf(g), s); return g; });
  };
  watched.set(lib, w);
  return w;
}

let shared: Library | undefined;
export function serve(lib: Library) { if (watch(lib)) shared = lib; }

export function askLate<T>(id: string, ask: () => T, lib = shared): T {
  const w = watch(lib);
  if (!w) return ask();
  w.now = id;
  try { return ask(); } finally { w.now = null; }
}

export function splitLate(lib: Library, id: string, s: Split) { watch(lib)?.splits.set(id, s); }

export function takeLate(g: Got): ((material: string) => boolean) | undefined {
  const k = keyOf(g), s = fetched.get(k);
  if (s) fetched.delete(k);
  return s?.swapped;
}

export const decodeAll = (g: Got) => restImages(g, sourcesOf(g as Model));

let made: Taker | null = null;
export function offerTaker(t: Taker) { made = t; queueMicrotask(() => { if (made === t) made = null; }); }
export function takeTaker(): Taker | null { const t = made; made = null; return t; }
