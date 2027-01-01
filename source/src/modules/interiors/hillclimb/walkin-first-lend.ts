


const FORMATS = new Set<string | null>(['RGBA', 'BGRA', 'RGBX', 'BGRX']);
const SIDE = 8;

let on: boolean | undefined;

function frameOf(img: ImageBitmap): VideoFrame | null {
  on ??= typeof VideoFrame !== 'undefined' && typeof navigator !== 'undefined' && /Chrome\/\d+/.test(navigator.userAgent);
  if (!on || !img.width) return null;
  let f: VideoFrame;
  try { f = new VideoFrame(img, { timestamp: 0 }); } catch { return null; }
  const c = f.colorSpace;
  if (FORMATS.has(f.format) && c.primaries === 'bt709' && c.transfer === 'iec61966-2-1' && f.displayWidth === img.width && f.displayHeight === img.height) return f;
  f.close();
  return null;
}

async function unlend(f: VideoFrame): Promise<ImageBitmap> {
  try { return await createImageBitmap(f); } finally { f.close(); }
}

export function takeLent(handle: (e: MessageEvent) => unknown, fail = () => (self as unknown as Worker).postMessage(null)) {
  return (e: MessageEvent) => {
    const p = e.data?.picture as unknown;
    if (typeof VideoFrame === 'undefined' || !(p instanceof VideoFrame)) return handle(e);
    return unlend(p).then((picture) => handle({ data: { ...e.data, picture } } as MessageEvent), fail);
  };
}

function bytesOf(img: ImageBitmap) {
  const g = new OffscreenCanvas(SIDE, SIDE).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0, SIDE, SIDE);
  return g.getImageData(0, 0, SIDE, SIDE).data;
}

export async function lendsFaithfully(): Promise<boolean> {
  if (typeof ImageData === 'undefined' || typeof VideoFrame === 'undefined') return false;
  try {
    for (const solid of [true, false]) {
      const px = Uint8ClampedArray.from({ length: SIDE * SIDE * 4 }, (_, i) => (solid && (i & 3) === 3 ? 255 : (i * 97 + (i >> 2) * 31 + 13) & 255));
      const img = await createImageBitmap(new ImageData(px, SIDE, SIDE), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      let back: ImageBitmap | undefined;
      try {
        const f = frameOf(img);
        if (!f) return false;
        const a = bytesOf(img);
        img.close();
        back = await unlend(f);
        const b = bytesOf(back);
        if (a.length !== b.length || !a.every((v, i) => v === b[i])) return false;
      } finally { img.close(); back?.close(); }
    }
    return true;
  } catch { return false; }
}

let able: Promise<boolean> | undefined;

export async function lend(img: ImageBitmap, can = (able ??= lendsFaithfully())): Promise<VideoFrame | null> {
  return (await can) ? frameOf(img) : null;
}
