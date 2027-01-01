import { encode } from './blocks-fit.ts';
import type { Job } from './blocks.ts';

const ctx = self as unknown as Worker;

ctx.onmessage = async ({ data: j }: MessageEvent<Job>) => {
  try {
    const img = await createImageBitmap(j.blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', resizeWidth: j.width, resizeHeight: j.height, resizeQuality: 'high' });
    const { width: w, height: h } = img;
    let px: Uint8ClampedArray;
    try {
      const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!;
      g.drawImage(img, 0, 0);
      px = g.getImageData(0, 0, w, h).data;
    } finally { img.close(); }
    const mips = encode(px, w, h, j.codec, j.srgb);
    ctx.postMessage({ id: j.id, mips }, (mips ?? []).map((m) => m.data.buffer as ArrayBuffer));
  } catch (err) { ctx.postMessage({ id: j.id, err: String(err) }); }
};
