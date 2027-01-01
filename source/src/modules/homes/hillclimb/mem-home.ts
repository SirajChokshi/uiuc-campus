
import type * as THREE from 'three/webgpu';
import { keepOnGpu, rememberImage, watchImages } from '../../../core/kept-images.ts';


type Any = any;

const again = (blob: Blob, opts: ImageBitmapOptions, w: number, h: number) => async () => {
  const img = await createImageBitmap(blob, opts);
  if (w === img.width) return img;
  try { return await createImageBitmap(img, { ...opts, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); } finally { img.close(); }
};

export function keepLightMap(renderer: unknown, t: THREE.Texture, blob: Blob, opts: ImageBitmapOptions): () => void {
  const img = t.image as ImageBitmap;
  let end: (() => void) | undefined;
  if (watchImages(renderer)) {
    rememberImage(t.source, again(blob, opts, img.width, img.height));
    end = keepOnGpu([t]);
  }
  return () => {
    end?.();
    t.dispose();
    img.close();
    const now = t.source.data as ImageBitmap | null;
    if (now !== img) now?.close?.();
  };
}

type Half = { data: Uint16Array; width: number; height: number };
const NONE = new Uint16Array(0);

export class LateAtlas {
  private r: Any;
  private t: THREE.DataTexture;
  private width: number; private height: number; private rows: number;

  private constructor(r: Any, t: THREE.DataTexture, width: number, height: number, rows: number) {
    this.r = r; this.t = t; this.width = width; this.height = height; this.rows = rows;
  }

  static can(renderer: unknown) {
    const r = renderer as Any, b = r?.backend;
    return b?.isWebGPUBackend === true && typeof b.device?.queue?.writeTexture === 'function' && typeof b.get === 'function' && typeof b.has === 'function'
      && typeof r.initTexture === 'function' && typeof r._textures?.has === 'function';
  }

  static over(renderer: unknown, t: THREE.DataTexture, width: number, height: number, rows: number) { return new LateAtlas(renderer, t, width, height, rows); }

  put(y: number, texels: Uint16Array) {
    const { r, t, width, height, rows } = this, b = r.backend;
    if ((t.image as Half).height !== height || (t.image as Half).width !== width) {
      t.dispose();
      t.source.data = { data: NONE, width, height } as Any;
      t.source.dataReady = false;
      t.needsUpdate = true;
    }
    r.initTexture(t);
    const gpu = b.has(t) ? b.get(t).texture : null;
    if (!gpu) { console.warn(`[homes] no storage for ${t.name}`); return; }
    b.device.queue.writeTexture({ texture: gpu, origin: [0, y, 0] }, texels, { bytesPerRow: width * 8, rowsPerImage: rows }, [width, rows, 1]);
  }
}
