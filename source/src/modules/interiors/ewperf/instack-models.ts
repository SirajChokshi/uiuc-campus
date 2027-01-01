
import * as THREE from 'three/webgpu';
import type { Assets } from '../../../core/assets.ts';
import { Library, type Lean } from '../library.ts';

export const EDGE = 128;
const IDLE = 20;

interface Ref { index: number }
interface GltfMaterial {
  pbrMetallicRoughness?: { baseColorTexture?: Ref; metallicRoughnessTexture?: Ref };
  normalTexture?: Ref; occlusionTexture?: Ref; emissiveTexture?: Ref;
  extensions?: Record<string, Record<string, unknown>>; extras?: unknown;
}
interface GltfTexture { source?: number; extensions?: Record<string, { source?: number }> }
export interface Gltf { materials?: GltfMaterial[]; textures?: GltfTexture[]; images?: { uri?: string }[] }

const METAL = 'instackMetal';
const marker = new THREE.Texture();

export function trimGltf(g: Gltf) {
  const used = new Set<number>();
  const use = (r: Ref | undefined) => {
    const t = r && g.textures?.[r.index];
    if (!t) return;
    if (t.source !== undefined) used.add(t.source);
    for (const x of Object.values(t.extensions ?? {})) if (x.source !== undefined) used.add(x.source);
  };
  for (const m of g.materials ?? []) {
    delete m.normalTexture; delete m.occlusionTexture;
    const p = m.pbrMetallicRoughness;
    if (p?.metallicRoughnessTexture) {
      delete p.metallicRoughnessTexture;
      m.extras = { ...(m.extras && typeof m.extras === 'object' ? m.extras : {}), [METAL]: true };
    }
    for (const x of Object.values(m.extensions ?? {})) for (const k of Object.keys(x)) if (k.endsWith('Texture')) delete x[k];
    use(p?.baseColorTexture); use(m.emissiveTexture);
  }
  g.images?.forEach((img, i) => { if (!used.has(i)) delete img.uri; });
}

let pen: OffscreenCanvasRenderingContext2D | null = null;
export function readPicture(img: CanvasImageSource, x = 0, y = 0, w = (img as ImageBitmap).width, h = (img as ImageBitmap).height) {
  pen ??= new OffscreenCanvas(EDGE, EDGE).getContext('2d', { willReadFrequently: true })!;
  pen.clearRect(0, 0, EDGE, EDGE);
  pen.imageSmoothingQuality = 'high';
  pen.drawImage(img, x, y, w, h, 0, 0, EDGE, EDGE);
  return new Uint8Array(pen.getImageData(0, 0, EDGE, EDGE).data.buffer);
}

const read = new WeakMap<object, Uint8Array>();
export const pixelsOf = (img: object) => read.get(img);

export function readModel(root: THREE.Object3D, reader: (img: ImageBitmap) => Uint8Array = readPicture) {
  const done = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
      if (done.has(m)) continue;
      done.add(m);
      if (m.userData[METAL]) m.metalnessMap = marker;
      const e = m.emissive, lit = !!m.emissiveMap || m.name.startsWith('emissive_') || (!!e && Math.max(e.r, e.g, e.b) * (m.emissiveIntensity ?? 1) > 0.5);
      const tex = ((lit && m.emissiveMap) || m.map) as (THREE.Texture & { isCompressedTexture?: boolean }) | null;
      const img = tex?.image as (ImageBitmap & { data?: unknown }) | undefined;
      if (!img?.width || tex!.isCompressedTexture || img.data || read.has(img)) continue;
      read.set(img, reader(img));
    }
  });
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of [mesh.material].flat()) for (const v of Object.values(m)) {
      const img = (v as THREE.Texture | null)?.isTexture ? ((v as THREE.Texture).image as ImageBitmap | null) : null;
      if (img && read.has(img)) img.close?.();
    }
  });
}

const LEAN: Lean = { trim: (g) => trimGltf(g as Gltf), read: (root) => readModel(root) };

export const leanLibrary = (assets: Assets) => new Library(assets, 'low', undefined, LEAN);

export class Idling {
  private t = 0;
  tick(dt: number, busy: boolean, lib: Library | null) {
    if (busy || !lib?.models.size) { this.t = 0; return; }
    if ((this.t += dt) < IDLE) return;
    this.t = 0;
    void lib.use([]);
  }
}
