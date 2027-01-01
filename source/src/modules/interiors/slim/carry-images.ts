
import type * as THREE from 'three/webgpu';
import { keepOnGpu, readKept, rememberImage, watchImages, type Again } from '../../../core/kept-images.ts';

type Source = THREE.Texture['source'];
export interface Size { width: number; height: number }
type Pic = Size & { close?: () => void };
type Read = () => Promise<THREE.Object3D | null>;

export interface Shelf {
  textures(root: THREE.Object3D): THREE.Texture[];
  shared: WeakSet<object>;
  free(root: THREE.Object3D): void;
}

const sizes = new WeakMap<Source, Size>();
const own = new WeakMap<THREE.Object3D, { end: () => void; read?: Promise<void>; unpin: (() => void)[]; gone: boolean }>();
interface Pooled { again: Again; end?: () => void }
const pooled = new WeakMap<Source, Pooled>(), entries = new WeakMap<object, Pooled>();

const decoded = (d: unknown): d is ImageBitmap => { const p = d as Pic | null; return !!p && typeof p.close === 'function' && p.width > 0; };

export function pooledImage(entry: object, root: THREE.Texture, again: () => Promise<THREE.Texture>) {
  if (entries.has(entry)) return;
  const p = { again: async () => (await again()).image as ImageBitmap };
  entries.set(entry, p); pooled.set(root.source, p);
}

export function dropPooled(entry: object) { entries.get(entry)?.end?.(); }

export function dropImages(root: THREE.Object3D) {
  const o = own.get(root);
  if (!o) return;
  o.gone = true;
  o.end();
  for (const f of o.unpin.splice(0)) f();
  own.delete(root);
}

function follow(source: Source, shared: WeakSet<object>) {
  let now = source.data;
  Object.defineProperty(source, 'data', {
    configurable: true, enumerable: true,
    get: () => now,
    set: (d) => { now = d; if (d) shared.add(d as object); },
  });
}

function sizeOf(t: THREE.Texture): Size {
  let z = sizes.get(t.source);
  if (!z) { const { width, height } = t.image as Size; sizes.set(t.source, (z = { width, height })); }
  return z;
}

function rereader(shelf: Shelf, read: Read) {
  let open: Promise<{ root: THREE.Object3D; list: THREE.Texture[]; taken: Set<Source> }> | null = null;
  const start = () => (open = read().then((root) => {
    if (!root) throw new Error('model did not load');
    const got = { root, list: shelf.textures(root), taken: new Set<Source>() };
    setTimeout(() => { open = null; shelf.free(root); }, 0);
    return got;
  }, (err) => { open = null; throw err; }));
  return (i: number, { width, height }: Size): Again => async () => {
    const got = await (open ?? start());
    const t = got.list[i], d = t?.image as Pic | undefined;
    if (!t || !decoded(d) || d.width !== width || d.height !== height || got.taken.has(t.source)) throw new Error('image changed');
    got.taken.add(t.source);
    t.source.data = { width: 0, height: 0 } as never;
    return d;
  };
}

export class FurnitureImages {
  private shelf: Shelf;
  private constructor(shelf: Shelf) { this.shelf = shelf; }

  static on(renderer: unknown, shelf: Shelf) { return watchImages(renderer) ? new FurnitureImages(shelf) : null; }

  take(root: THREE.Object3D, read: Read): Size[] {
    const list = this.shelf.textures(root), mine: THREE.Texture[] = [], out = new Set<Size>(), again = rereader(this.shelf, read);
    list.forEach((t, i) => {
      if (!t.image) return;
      const z = sizeOf(t), p = pooled.get(t.source);
      out.add(z);
      if (p) {
        if (!p.end && decoded(t.image)) { follow(t.source, this.shelf.shared); rememberImage(t.source, p.again); p.end = keepOnGpu([t]); }
      } else if (!this.shelf.shared.has(t.image as object) && decoded(t.image)) {
        rememberImage(t.source, again(i, z));
        mine.push(t);
      }
    });
    own.set(root, { end: keepOnGpu(mine), unpin: [], gone: false });
    return [...out];
  }

  private wanted = new Set<string>();

  reads(items: readonly { model?: string }[], loaded: (key: string) => Iterable<Promise<THREE.Object3D | null>>): Promise<void> {
    this.wanted = new Set();
    for (const it of items as readonly { model?: string; color?: unknown; dye?: unknown }[]) if (it.model && (it.color !== undefined || it.dye !== undefined)) this.wanted.add(it.model);
    return Promise.all([...this.wanted].flatMap((k) => [...loaded(k)].map((r) => r.then((root) => root && this.pin(root))))).then(() => {});
  }

  async ready(key: string, files: readonly { scene: Promise<THREE.Object3D | null> }[]) {
    if (this.wanted.has(key)) await Promise.all(files.map(async (f) => { const root = await f.scene; if (root) await this.pin(root); }));
  }

  private pin(root: THREE.Object3D): Promise<void> {
    const o = own.get(root);
    if (!o) return Promise.resolve();
    if (o.read) return o.read;
    const sources = new Set<Source>();
    root.traverse((c) => {
      const m = (c as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (m && !Array.isArray(m)) for (const t of [m.map, m.metalnessMap]) if (t?.isTexture) sources.add(t.source);
    });
    return (o.read = Promise.all([...sources].map((s) => readKept(s).then((f) => { if (o.gone) f(); else o.unpin.push(f); }, () => {}))).then(() => {}));
  }
}
