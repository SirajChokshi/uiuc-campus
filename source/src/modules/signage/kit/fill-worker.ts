import { meanOf, pad, pixelsIn, type Fill } from './fill.ts';

const ctx = self as unknown as Worker;
let g: OffscreenCanvasRenderingContext2D | undefined;

ctx.onmessage = async (e: MessageEvent<{ id: number; img: VideoFrame; f: Fill; size: number }>) => {
  const { id, img, f, size } = e.data;
  let b: ImageBitmap | undefined;
  try {
    try { b = await createImageBitmap(img, { premultiplyAlpha: 'none' }); } finally { img.close(); }
    if (!g) { g = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true })!; g.imageSmoothingQuality = 'high'; }
    const px = pixelsIn(g, b, f), out = { px: pad(px, f, new Uint32Array(f.w * f.h)), mean: meanOf(px) };
    ctx.postMessage({ id, out }, [out.px.buffer as ArrayBuffer]);
  } catch (err) { ctx.postMessage({ id, err: String(err) }); }
  b?.close();
};
