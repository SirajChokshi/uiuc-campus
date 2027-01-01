
import * as THREE from 'three/webgpu';
import type { GLTFLoaderPlugin, GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import { imageSize, imageType } from '../../../core/assets.ts';
import { indoorWork } from '../../../core/progress.ts';

const RAW: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
const IMAGES = 8;
const SLICE = 3, LEAST = 1;

export class Gate {
  private busy = 0;
  private queue: (() => void)[] = [];
  private most: () => number;
  constructor(most: () => number) { this.most = most; }
  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.busy >= this.most() || this.queue.length) { const turn = new Promise<void>((r) => this.queue.push(r)); this.wake(); await turn; }
    else this.busy++;
    try { return await job(); } finally { this.busy--; this.wake(); }
  }
  wake() { while (this.queue.length && this.busy < this.most()) { this.busy++; this.queue.shift()!(); } }
}

const images = new Gate(() => IMAGES);
const smaller = (w: number, h: number, edge: number): ImageBitmapOptions | null => {
  const k = edge / Math.max(w, h);
  return k < 1 ? { ...RAW, resizeWidth: Math.max(1, Math.round(w * k)), resizeHeight: Math.max(1, Math.round(h * k)), resizeQuality: 'medium' } : null;
};

export function decodeFitted(bytes: ArrayBuffer, type: string, edge: number): Promise<ImageBitmap> {
  return images.run(async () => {
    const blob = new Blob([bytes], { type: imageType(bytes, type) }), size = imageSize(new Uint8Array(bytes));
    if (size) return createImageBitmap(blob, smaller(size[0], size[1], edge) ?? RAW);
    const full = await createImageBitmap(blob, RAW), o = smaller(full.width, full.height, edge);
    if (!o) return full;
    try { return await createImageBitmap(full, o); } finally { full.close(); }
  });
}

interface Parser {
  json: { images: { uri?: string; bufferView?: number; mimeType?: string; extras?: unknown }[] };
  sourceCache: (Promise<THREE.Texture> | undefined)[];
  getDependency(type: string, i: number): Promise<ArrayBuffer>;
  loadImageSource(i: number, loader: { isImageBitmapLoader?: boolean }): Promise<THREE.Texture>;
  loadBuffer(i: number): Promise<ArrayBuffer>;
}

export function fittedImages(edge: number, buffers?: Map<number, ArrayBuffer>) {
  return (parser: GLTFParser): GLTFLoaderPlugin => {
    const P = parser as unknown as Parser, orig = P.loadImageSource.bind(P);
    if (buffers?.size) { const read = P.loadBuffer.bind(P); P.loadBuffer = (i) => { const b = buffers.get(i); return b ? Promise.resolve(b) : read(i); }; }
    P.loadImageSource = (i, via) => {
      const d = P.json.images[i];
      if (!via.isImageBitmapLoader || d.bufferView === undefined) return orig(i, via);
      const had = P.sourceCache[i];
      if (had) return had.then((t) => t.clone());
      return (P.sourceCache[i] = P.getDependency('bufferView', d.bufferView).then(async (b) => {
        const t = new THREE.Texture(await decodeFitted(b, d.mimeType ?? '', edge));
        t.needsUpdate = true;
        if (d.extras && typeof d.extras === 'object') Object.assign(t.userData, d.extras);
        t.userData.mimeType = d.mimeType;
        return t;
      }).catch((err) => { console.error("THREE.GLTFLoader: Couldn't load texture", err); throw err; }));
    };
    return { name: 'COMMONS_fitted_images' };
  };
}

function nextFrame() {
  return new Promise<void>((ok) => {
    if (typeof requestAnimationFrame !== 'function') { setTimeout(ok, 0); return; }
    const t = setTimeout(ok, 50);
    requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); ok(); }, 0));
  });
}

export class ModelPace {
  private waits = 0;
  private spent = 0;
  private since = 0;
  private rest: Promise<void> | null = null;

  get urgent() { return this.waits > 0 || !!indoorWork(); }
  hurry<T>(p: Promise<T>): Promise<T> {
    this.waits++;
    const done = () => { this.waits--; };
    p.then(done, done);
    return p;
  }
  async turn() {
    if (this.urgent) return;
    while (this.rest) { await this.rest; if (this.urgent) return; }
    if (performance.now() - this.since > 50) { this.spent = 0; this.since = performance.now(); }
    if (this.spent < SLICE) return;
    this.rest = nextFrame().then(() => { this.rest = null; this.spent = 0; this.since = performance.now(); });
    await this.rest;
  }
  charge<T>(parse: () => T): T {
    const t = performance.now();
    try { return parse(); } finally { this.spent += Math.max(LEAST, performance.now() - t); }
  }
}
