import { encodeWith, type MakeSurface } from './library-budget.ts';

const make: MakeSurface = (w, h) => {
  const img = new OffscreenCanvas(w, h), g = img.getContext('2d');
  if (!g) throw new Error('no 2D canvas');
  return { img, g, blob: (type, quality) => img.convertToBlob({ type, quality }) };
};

self.onmessage = async ({ data: { id, src } }: MessageEvent<{ id: number; src: ImageBitmap | Blob }>) => {
  let bmp: ImageBitmap | null = null;
  try {
    bmp = src instanceof Blob ? await createImageBitmap(src) : src;
    self.postMessage({ id, out: await encodeWith(make, bmp, bmp.width, bmp.height) });
  } catch (e) { self.postMessage({ id, err: String(e) }); }
  finally { bmp?.close(); }
};
