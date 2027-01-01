
export const FULL = { side: 1600, low: 100_000, high: 200_000, q: 0.84, best: 0.92, least: 0.5 };
export const THUMB = { side: 360, low: 0, high: 24_000, q: 0.72, best: 0.72, least: 0.45 };
export type Budget = typeof FULL;

export interface Encoded { full: Blob; thumb: Blob; w: number; h: number }
export type Encode = (image: Blob) => Promise<Encoded>;

export interface Source { w: number; h: number; encode(scale: number, type: string, q: number): Promise<Blob | null> }

let format = 'image/webp';
export const resetFormat = () => { format = 'image/webp'; };

async function encodeAs(src: Source, scale: number, q: number): Promise<Blob> {
  let b = await src.encode(scale, format, q);
  if (format === 'image/webp' && b?.type !== 'image/webp') {
    format = 'image/jpeg';
    b = await src.encode(scale, format, q);
  }
  if (!b || !b.size) throw new Error('image not encoded');
  return b;
}

export async function squeeze(src: Source, B: Budget = FULL): Promise<{ blob: Blob; w: number; h: number }> {
  let scale = 1, q = B.q;
  let blob = await encodeAs(src, scale, q);
  if (blob.size < B.low && B.best > q && Math.max(src.w, src.h) >= 800) {
    const better = await encodeAs(src, scale, B.best);
    if (better.size <= B.high) blob = better;
  }
  for (let i = 0; i < 4 && blob.size > B.high; i++) {
    const over = blob.size / (B.high * 0.92);
    if (q > B.least) q = Math.max(B.least, q - Math.min(0.25, 0.08 + 0.3 * Math.log(over)));
    else scale *= Math.max(0.6, Math.sqrt(1 / over));
    blob = await encodeAs(src, scale, q);
  }
  return { blob, w: Math.max(1, Math.round(src.w * scale)), h: Math.max(1, Math.round(src.h * scale)) };
}


export interface Surface { img: CanvasImageSource & { width: number; height: number }; g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D; blob(type: string, q: number): Promise<Blob | null> }
export type MakeSurface = (w: number, h: number) => Surface;

export const free = (c: { width: number; height: number }) => { c.width = c.height = 0; };

function scaled(make: MakeSurface, img: CanvasImageSource, w: number, h: number, side: number): Surface {
  const k = Math.min(1, side / Math.max(w, h)), W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
  const s = make(W, H);
  s.g.fillStyle = '#000'; s.g.fillRect(0, 0, W, H);
  s.g.imageSmoothingEnabled = true; s.g.imageSmoothingQuality = 'high';
  s.g.drawImage(img, 0, 0, W, H);
  return s;
}

async function pack(make: MakeSurface, s: Surface, B: Budget) {
  const w = s.img.width, h = s.img.height;
  let small: Surface | null = null, at = 1;
  try {
    return await squeeze({
      w, h,
      encode(scale, type, q) {
        if (scale !== at) {
          if (small) free(small.img);
          small = scale === 1 ? null : scaled(make, s.img, w, h, Math.max(w, h) * scale);
          at = scale;
        }
        return (small ?? s).blob(type, q);
      },
    }, B);
  } finally { const left = small as Surface | null; if (left) free(left.img); }
}

export async function encodeWith(make: MakeSurface, img: CanvasImageSource, w: number, h: number, own?: Surface): Promise<Encoded> {
  const big = own && Math.max(w, h) <= FULL.side ? own : scaled(make, img, w, h, FULL.side);
  const small = scaled(make, big.img, big.img.width, big.img.height, THUMB.side);
  try {
    const [f, t] = await Promise.all([pack(make, big, FULL), pack(make, small, THUMB)]);
    return { full: f.blob, thumb: t.blob, w: f.w, h: f.h };
  } finally { free(small.img); if (big !== own) free(big.img); }
}
