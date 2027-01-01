
import type * as THREE from 'three/webgpu';
import { keepModelOnGpu, keepOnGpu, readKept, rememberImage, watchImages } from '../../core/kept-images.ts';

type Model = { scene: THREE.Object3D; parser?: { associations?: Map<unknown, unknown> } };

async function decode(blob: Blob, edge: number) {
  const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const img = await createImageBitmap(blob, o), k = edge / Math.max(img.width, img.height);
  if (!(k < 1)) return img;
  const small = await createImageBitmap(img, { ...o, resizeWidth: Math.max(1, Math.round(img.width * k)), resizeHeight: Math.max(1, Math.round(img.height * k)), resizeQuality: 'medium' }); img.close();
  return small;
}
const again = (blob: Blob, edge: number) => () => decode(blob, edge);

export const decodeImage = decode;
export function remember(renderer: unknown, t: THREE.Texture, blob: Blob, edge: number) {
  if (watchImages(renderer)) rememberImage(t.source, again(blob, edge));
}

export function drawnUnder(root: THREE.Object3D) {
  const out = new Set<THREE.Texture>(), seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const x of Array.isArray(m) ? m : [m]) {
      if (seen.has(x)) continue;
      seen.add(x);
      for (const v of Object.values(x)) if ((v as THREE.Texture | null)?.isTexture) out.add(v as THREE.Texture);
    }
  });
  return out;
}

const sourcesOf = (g: Model) => {
  const out = new Set<object>();
  for (const t of drawnUnder(g.scene)) out.add(t.source);
  g.parser?.associations?.forEach((_, x) => { if ((x as THREE.Texture)?.isTexture) out.add((x as THREE.Texture).source); });
  return out;
};

export class HeroTexels {
  private on: boolean;
  private models = new Set<Model>();
  private asked = new Map<string, Promise<unknown>>();
  private held = new Set<object>();
  private undo: (() => void)[] = [];
  private reads: (() => void)[] = [];

  constructor(renderer: unknown) { this.on = watchImages(renderer); }

  once<T>(id: string, lod: number, ask: () => Promise<T>): Promise<T> {
    if (!this.on) return ask();
    const k = `${id}|${lod}`;
    let p = this.asked.get(k) as Promise<T> | undefined;
    if (!p) this.asked.set(k, (p = ask()));
    return p;
  }

  model(g: Model) { if (this.on) this.models.add(g); }

  image<T extends THREE.Texture | null>(p: Promise<T>, read: boolean): Promise<T> {
    if (!this.on) return p;
    return p.then(async (t) => {
      if (!t || !this.on) return t;
      if (!this.held.has(t.source)) { this.held.add(t.source); this.undo.push(keepOnGpu([t])); }
      if (read) {
        const done = await readKept(t.source);
        if (this.on) this.reads.push(done); else done();
      }
      return t;
    });
  }

  settle(root: THREE.Object3D) {
    if (!this.on) return;
    const drawn = [...drawnUnder(root)];
    for (const g of this.models) {
      const mine = sourcesOf(g);
      this.undo.push(keepModelOnGpu(g, drawn.filter((t) => mine.has(t.source))));
    }
    this.models.clear(); this.asked.clear();
    for (const f of this.reads.splice(0)) f();
  }

  end() {
    this.on = false;
    for (const f of this.undo.splice(0)) f();
    for (const f of this.reads.splice(0)) f();
    this.models.clear(); this.asked.clear(); this.held.clear();
  }
}
