import { encodeLean, stored, type LeanJob } from './lean-encode.ts';

const ctx = self as unknown as Worker;

function drawn(img: ImageBitmap, w: number, h: number): Uint8Array | null {
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!;
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, w, h).data;
  for (let i = 3; i < px.length; i += 4) if (px[i] < 255) return null;
  return new Uint8Array(px.buffer, px.byteOffset, px.byteLength);
}

ctx.onmessage = async ({ data }: MessageEvent<{ id: number } & LeanJob>) => {
  try {
    const { id, image, width, height, srgb, mask } = data;
    let d: Uint8Array | null;
    if ('width' in image) d = drawn(image, width, height);
    else if (!(d = await stored(image, width, height))) { ctx.postMessage({ id, retry: true }); return; }
    const mips = d && encodeLean(d, width, height, srgb, mask);
    ctx.postMessage({ id, mips }, (mips ?? []).map((m) => m.data.buffer as ArrayBuffer));
  } catch (err) { ctx.postMessage({ id: data.id, err: String(err) }); }
};
