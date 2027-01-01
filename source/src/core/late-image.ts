

export interface LateImage { blob: Blob; width: number; height: number; scaled: boolean }

const PLAIN: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
const fitted = (w: number, h: number): ImageBitmapOptions => ({ resizeWidth: w, resizeHeight: h, resizeQuality: 'high', ...PLAIN });

export async function decodeLate(src: LateImage, w = src.width, h = src.height): Promise<ImageBitmap> {
  const img = await createImageBitmap(src.blob, src.scaled ? fitted(src.width, src.height) : PLAIN);
  if (img.width !== src.width || img.height !== src.height) { img.close(); throw new Error('image size differs from its header'); }
  if (w === img.width && h === img.height) return img;
  try { return await createImageBitmap(img, fitted(w, h)); } finally { img.close(); }
}

export function inTurn<J, T>(start: (job: J) => Promise<T> | T, work: (job: J, got: T | undefined) => void | Promise<void>) {
  const queue: J[] = [];
  let busy = false, ahead: Promise<T | undefined> | undefined;
  const begin = () => { try { return Promise.resolve(start(queue[0])).catch(() => undefined); } catch { return Promise.resolve(undefined); } };
  const drain = async () => {
    busy = true;
    while (queue.length) {
      const got = await (ahead ?? begin());
      const job = queue.shift()!;
      ahead = queue.length ? begin() : undefined;
      const going = work(job, got);
      if (going) await going;
    }
    busy = false;
  };
  return (job: J) => { queue.push(job); if (!busy) void drain(); };
}
