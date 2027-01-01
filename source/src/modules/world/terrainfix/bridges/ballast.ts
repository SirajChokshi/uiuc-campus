

export const BALLAST_TILE = 1.4;
export const BALLAST_LAYER = 'ballast';

export interface BallastMaps { a: Uint8ClampedArray; n: Uint8ClampedArray; o: Uint8ClampedArray; tile: [number, number]; orm: boolean }

export function splitBallast(px: Uint8ClampedArray, n: number): BallastMaps {
  const row = n * 4, size = row * n, a = new Uint8ClampedArray(size), nm = new Uint8ClampedArray(size), o = new Uint8ClampedArray(size);
  for (let y = 0; y < n; y++) {
    const to = (n - 1 - y) * row;
    a.set(px.subarray(y * row, y * row + row), to);
    for (let x = 0; x < row; x += 4) {
      const i = size + y * row + x, j = to + x, ao = px[i + 2];
      nm[j] = px[i]; nm[j + 1] = px[i + 1]; nm[j + 2] = 255; nm[j + 3] = 255;
      o[j] = ao; o[j + 1] = 250 - ao * 0.08; o[j + 2] = 0; o[j + 3] = 255;
    }
  }
  return { a, n: nm, o, tile: [BALLAST_TILE, BALLAST_TILE], orm: true };
}

export async function loadBallast(n: number): Promise<BallastMaps | null> {
  try {
    if (typeof createImageBitmap !== 'function') return null;
    const r = await fetch(new URL('./ballast.webp', import.meta.url).href);
    if (!r.ok) return null;
    const bmp = await createImageBitmap(await r.blob(), { resizeWidth: n, resizeHeight: n * 2, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const g = new OffscreenCanvas(n, n * 2).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0); bmp.close();
    return splitBallast(g.getImageData(0, 0, n, n * 2).data, n);
  } catch { return null; }
}
