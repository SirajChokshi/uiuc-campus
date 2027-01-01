
import type { Rows } from './texpath-chain.ts';

const FORMATS = new Set<string | null>(['RGBA', 'BGRA', 'RGBX', 'BGRX']);

function frameOf(img: ImageBitmap): VideoFrame | null {
  try {
    const f = new VideoFrame(img, { timestamp: 0 });
    if (FORMATS.has(f.format) && f.codedWidth === img.width && f.codedHeight === img.height && f.allocationSize() === img.width * img.height * 4
      && f.colorSpace.transfer === 'iec61966-2-1' && f.colorSpace.primaries === 'bt709') return f;
    f.close();
  } catch {   }
  return null;
}

function rowsOf(f: VideoFrame, w: number, h: number): Rows {
  const kind = f.format!;
  return {
    width: w, height: h, swap: kind[0] === 'B', solid: kind[3] === 'X',
    fill: async (into, y, rows) => { await f.copyTo(into as Uint8Array<ArrayBuffer>, { rect: { x: 0, y, width: w, height: rows } }); },
  };
}

let trusted: Promise<boolean> | undefined;
function trust() {
  return (trusted ??= (async () => {
    if (typeof VideoFrame === 'undefined' || !/Chrome\/\d+/.test(navigator.userAgent)) return false;
    const w = 8, h = 8, px = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < px.length; i++) px[i] = i % 4 === 3 ? 255 : (i * 97 + (i >> 3) * 31) & 255;
    const img = await createImageBitmap(new ImageData(px, w, h), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const f = frameOf(img);
    try {
      if (!f) return false;
      const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true, colorSpace: 'srgb' })!;
      g.drawImage(img, 0, 0);
      const want = g.getImageData(0, 4, w, 4).data, got = new Uint8Array(want.length), r = rowsOf(f, w, h);
      await r.fill(got, 4, 4);
      for (let i = 0; i < got.length; i++) {
        const c = i & 3, v = c === 3 && r.solid ? 255 : got[r.swap && c !== 3 ? i - c + 2 - c : i];
        if (v !== want[i]) return false;
      }
      return true;
    } finally { f?.close(); img.close(); }
  })().catch(() => { trusted = undefined; return false; }));
}

export async function overFrame<T>(img: ImageBitmap, use: (rows: Rows) => Promise<T | undefined>): Promise<T | undefined> {
  if (!(await trust())) return undefined;
  const f = frameOf(img);
  if (!f) return undefined;
  try { return await use(rowsOf(f, img.width, img.height)); } catch { return undefined; } finally { f.close(); }
}
