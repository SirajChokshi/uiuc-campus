import { broadTone, type Source, type ToneJob } from './hero-tone.ts';

async function read(s: Source, w: number, h: number): Promise<Uint8ClampedArray | null> {
  if ('pixels' in s) return s.pixels;
  const img = 'file' in s ? await createImageBitmap(s.file) : s.bitmap;
  try {
    if ('file' in s && (img.width !== w || img.height !== h)) return null;
    const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.imageSmoothingQuality = 'high';
    if (s.flip) g.setTransform(1, 0, 0, -1, 0, h);
    g.drawImage(img, 0, 0, w, h);
    return g.getImageData(0, 0, w, h).data;
  } finally { img.close(); }
}

self.onmessage = async (e: MessageEvent<{ id: number; job: ToneJob }>) => {
  const { id, job: j } = e.data;
  let out: Uint8Array | null = null;
  try {
    const [m, c] = await Promise.all([read(j.mask, j.w, j.h), read(j.color, j.w, j.h)]);
    if (m && c) out = broadTone(c, m, j.w, j.h, j, j.sigma, j.gain);
  } catch {   }
  (self as unknown as Worker).postMessage({ id, out }, out ? [out.buffer as ArrayBuffer] : []);
};
