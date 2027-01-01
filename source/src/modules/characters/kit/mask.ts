import type * as THREE from 'three/webgpu';
import type { Assets } from '../../../core/assets.ts';

export interface Mask { data: Uint8Array; width: number; height: number }

const EXACT: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' };

function through(img: TexImageSource & { width: number; height: number }): Mask | null {
  const { width, height } = img;
  if (!width || !height || typeof OffscreenCanvas === 'undefined') return null;
  const gl = new OffscreenCanvas(1, 1).getContext('webgl2') as WebGL2RenderingContext | null;
  if (!gl) return null;
  try {
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return null;
    const data = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return gl.getError() === gl.NO_ERROR ? { data, width, height } : null;
  } catch { return null; } finally { gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}

function held(t: THREE.Texture): Mask | null {
  const img = t.image as { data?: ArrayLike<number>; width: number; height: number } | null;
  if (!img?.width || !img.height) return null;
  if (img.data) {
    const d = img.data, ch = d.length / (img.width * img.height);
    if (ch !== 3 && ch !== 4) return null;
    const data = new Uint8Array(img.width * img.height * 4);
    for (let i = 0; i < img.width * img.height; i++) for (let c = 0; c < ch; c++) data[i * 4 + c] = d[i * ch + c];
    return { data, width: img.width, height: img.height };
  }
  return through(img as unknown as HTMLImageElement);
}

function hasAlpha(b: Uint8Array) {
  const tag = (o: number) => String.fromCharCode(...b.subarray(o, o + 4));
  if (b[0] === 0x89 && b[1] === 0x50) {
    if (b[25] === 4 || b[25] === 6) return true;
    for (let o = 8; o + 8 <= b.length; o += 12 + ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3])) { const t = tag(o + 4); if (t === 'tRNS') return true; if (t === 'IDAT') break; }
    return false;
  }
  if (tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    const k = tag(12);
    if (k === 'VP8X') return (b[20] & 0x10) !== 0;
    if (k === 'VP8L') return (b[24] & 0x10) !== 0;
    return false;
  }
  return !(b[0] === 0xff && b[1] === 0xd8);
}

function settle(m: Mask | null, alpha?: boolean) {
  if (!m) return null;
  const d = m.data;
  if (alpha === undefined) { alpha = false; for (let i = 3; i < d.length && !alpha; i += 4) alpha = d[i] !== 255; }
  if (!alpha) for (let i = 3; i < d.length; i += 4) d[i] = 0;
  return m;
}

export async function readMask(assets: Partial<Pick<Assets, 'fetch'>>, path: string, loaded: THREE.Texture | null): Promise<Mask | null> {
  try {
    if (assets.fetch && typeof createImageBitmap !== 'undefined') {
      const r = await assets.fetch(path);
      if (r.ok) {
        const blob = await r.blob(), alpha = hasAlpha(new Uint8Array(await blob.slice(0, 65536).arrayBuffer()));
        const img = await createImageBitmap(blob, EXACT);
        try { const m = through(img); if (m) return settle(m, alpha); } finally { img.close(); }
      }
    }
    if (!loaded) return null;
    const data = (loaded.image as { data?: unknown } | null)?.data;
    return data ? held(loaded) : settle(held(loaded));
  } catch { return null; }
}

export function fitMask({ data, width, height }: Mask, n: number): Uint8Array {
  const out = new Uint8Array(n * n * 4), sum = [0, 0, 0, 0];
  for (let y = 0; y < n; y++) {
    const y0 = Math.floor((y * height) / n), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * height) / n));
    for (let x = 0; x < n; x++) {
      const x0 = Math.floor((x * width) / n), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * width) / n));
      sum.fill(0);
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) for (let c = 0; c < 4; c++) sum[c] += data[(j * width + i) * 4 + c];
      const k = (y1 - y0) * (x1 - x0);
      for (let c = 0; c < 4; c++) out[(y * n + x) * 4 + c] = Math.round(sum[c] / k);
    }
  }
  return out;
}
