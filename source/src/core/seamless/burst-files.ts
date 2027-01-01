
import type { GLTFLoader, GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import { spend, watchViews, type Viewer } from '../../cutover/spkgltf.ts';
import { imageBlob } from '../slim/texpath-files.ts';

interface Link { uri?: string }
interface ImageLoader { isImageBitmapLoader?: boolean; load(url: string, ...rest: unknown[]): unknown }
interface Internals extends Viewer {
  json: { buffers?: Link[] };
  textureLoader: ImageLoader;
  loadBuffer(i: number): Promise<ArrayBuffer>;
}
interface Held { bytes: ArrayBuffer; type: string; blob?: Blob; users: number;   views: number; image: boolean; compare: boolean }

const alike = (a: ArrayBuffer, b: ArrayBuffer) => { const x = new Uint8Array(a), y = new Uint8Array(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };
const blobOf = (h: Held) => {
  if (h.blob) return h.blob;
  h.blob = imageBlob(new Uint8Array(h.bytes), h.type);
  if (h.image && !h.views && !h.compare) spend(h.bytes);
  return h.blob;
};
const libraries = new WeakMap<object, Map<string, Held>>();
const parses = new WeakMap<Map<string, string>, PackedFiles | null>();

export function heldImage(library: object, path: string): Promise<Blob> | undefined {
  const h = libraries.get(library)?.get(path);
  return h && Promise.resolve(blobOf(h));
}

export class PackedFiles {
  private all: Map<string, Held>;
  private files: Map<string, string>;
  private mine = new Map<string, Held>();
  private urls: string[] = [];
  private copied = new Set<string>();

  private spent(uri: string, h: Held) {
    if (--h.views > 0) return;
    const path = this.files.get(uri)!;
    if (this.all.get(path) === h) this.all.delete(path);
    spend(h.bytes);
  }

  static keep(files: Map<string, string>, library: object, loader: GLTFLoader, link: Link, path: string, bytes: ArrayBuffer, type: string, compare = false) {
    let p = parses.get(files);
    if (p === undefined) parses.set(files, (p = new PackedFiles(library, files, loader)));
    p?.keep(link, path, bytes, type, compare);
  }

  static release(files: Map<string, string>) {
    parses.get(files)?.release();
    parses.set(files, null);
  }

  private constructor(library: object, files: Map<string, string>, loader: GLTFLoader) {
    let all = libraries.get(library);
    if (!all) libraries.set(library, (all = new Map()));
    this.all = all; this.files = files;
    loader.register((parser) => this.serve(parser));
  }

  private keep(link: Link, path: string, bytes: ArrayBuffer, type: string, compare: boolean) {
    let uri = `packed:${path}`;
    for (let n = 1; this.files.has(uri); n++) uri = `packed${n}:${path}`;
    link.uri = uri;
    this.files.set(uri, path);
    let h = this.all.get(path);
    if (!h || (compare && (h.bytes.byteLength !== bytes.byteLength || !alike(h.bytes, bytes)))) this.all.set(path, (h = { bytes, type, users: 0, views: 0, image: type.startsWith('image/'), compare }));
    else if (h.bytes !== bytes) spend(bytes);
    h.users++;
    if (!h.image) h.views++;
    this.mine.set(uri, h);
  }

  private serve(parser: GLTFParser): GLTFLoaderPlugin {
    const P = parser as unknown as Internals, fetchBuffer = P.loadBuffer.bind(P);
    P.loadBuffer = (i) => {
      const h = this.mine.get(P.json.buffers?.[i]?.uri ?? '');
      return h && !this.copied.has(P.json.buffers![i].uri!) ? Promise.resolve(h.bytes) : fetchBuffer(i);
    };
    const via = P.textureLoader;
    if (!via.isImageBitmapLoader) {
      const load = via.load.bind(via);
      via.load = (url, ...rest) => {
        const h = this.mine.get(url);
        if (!h) return load(url, ...rest);
        const real = URL.createObjectURL(blobOf(h));
        this.urls.push(real);
        return load(real, ...rest);
      };
    }
    watchViews(P, (i) => {
      const uri = P.json.buffers?.[i]?.uri ?? '', h = this.mine.get(uri);
      if (!h || h.image || this.copied.has(uri)) return;
      this.copied.add(uri);
      this.spent(uri, h);
    });
    return { name: 'COMMONS_packed_files' };
  }

  private release() {
    for (const [uri, h] of this.mine) {
      if (!h.image && !this.copied.has(uri)) this.spent(uri, h);
      if (--h.users > 0) continue;
      if (this.all.get(this.files.get(uri)!) === h) this.all.delete(this.files.get(uri)!);
      spend(h.bytes);
    }
    this.mine.clear(); this.copied.clear();
    for (const u of this.urls.splice(0)) URL.revokeObjectURL(u);
  }
}
