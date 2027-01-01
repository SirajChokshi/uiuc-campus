import * as THREE from 'three/webgpu';
import { fitTexture, imageSize, imageType } from './assets.ts';
import { readHdri } from './hifi.ts';
import { mime } from './packs.ts';
import { pngTexels } from './ultra-png.ts';

export const isHdrPath = (p: string) => /\.(exr|hdr)$/i.test(p);
export const isPicturePath = (p: string) => /\.(png|jpe?g|webp|exr|hdr)$/i.test(p);

export interface DecodeSpec {
  size: number;
  most: number;
  exact?: boolean;
  srgb: boolean;
  flipY?: boolean;
  clamp: boolean;
  anisotropy: number;
  floatMips?: boolean;
}

export function keptSize(w: number, h: number, s: Pick<DecodeSpec, 'size' | 'most' | 'exact'>): [number, number] {
  if (s.exact) return [w, h];
  let [W, H] = fitTexture(w, h, s.size);
  const k = s.most / Math.max(W, H);
  if (k < 1) { W = Math.max(1, Math.round(W * k)); H = Math.max(1, Math.round(H * k)); }
  return [W, H];
}

let table: Float32Array | null = null;
function halves() {
  if (!table) { table = new Float32Array(65536); for (let i = 0; i < 65536; i++) { const v = THREE.DataUtils.fromHalfFloat(i); table[i] = Number.isFinite(v) ? v : v > 0 ? 65504 : 0; } }
  return table;
}
function halvings(data: Uint16Array, w: number, h: number, W: number, H: number, ch: number) {
  const f = halves(), to = THREE.DataUtils.toHalfFloat;
  while ((w >> 1) >= W * 0.95 && (h >> 1) >= H * 0.95 && w > 1 && h > 1) {
    const w2 = w >> 1, h2 = h >> 1, out = new Uint16Array(w2 * h2 * ch), row = w * ch;
    for (let y = 0, o = 0; y < h2; y++) {
      let i = y * 2 * row;
      for (let x = 0; x < w2; x++, i += ch * 2) for (let c = 0; c < ch; c++) out[o++] = to((f[data[i + c]] + f[data[i + c + ch]] + f[data[i + c + row]] + f[data[i + c + row + ch]]) / 4);
    }
    data = out; w = w2; h = h2;
  }
  return { data, w, h };
}

export function decodeHdr(bytes: ArrayBuffer, path: string, s: DecodeSpec): THREE.DataTexture {
  const src = readHdri(bytes, path), im = src.image as { data: Uint16Array; width: number; height: number };
  let { data, width: w, height: h } = im;
  const ch = data.length / (w * h);
  const [W, H] = keptSize(w, h, s);
  ({ data, w, h } = halvings(data, w, h, W, H, ch));
  const bottomFirst = !src.flipY;
  if (bottomFirst !== !!s.flipY) {
    const row = w * ch, tmp = new Uint16Array(row);
    for (let a = 0, b = (h - 1) * row; a < b; a += row, b -= row) { tmp.set(data.subarray(a, a + row)); data.copyWithin(a, b, b + row); data.set(tmp, b); }
  }
  const t = new THREE.DataTexture(data, w, h, src.format as THREE.PixelFormat, THREE.HalfFloatType);
  t.flipY = false; t.mapping = THREE.UVMapping; t.colorSpace = THREE.NoColorSpace;
  mips(t, !s.exact && s.floatMips !== false);
  return t;
}

function mips(t: THREE.Texture, on: boolean) {
  t.generateMipmaps = on;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = on ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
}

const sniff = (b: Uint8Array) => (b[0] === 0x76 && b[1] === 0x2f && b[2] === 0x31 && b[3] === 0x01 ? '.exr' : b[0] === 0x23 && b[1] === 0x3f ? '.hdr' : '');

export async function decodeExact(blob: Blob, path: string): Promise<THREE.Texture> {
  const buf = await blob.arrayBuffer(), b = new Uint8Array(buf), hdr = sniff(b) || (isHdrPath(path) ? path : '');
  let t: THREE.Texture;
  if (hdr) t = decodeHdr(buf, hdr, { size: Infinity, most: Infinity, exact: true, srgb: false, clamp: true, anisotropy: 1 });
  else {
    const png = await pngTexels(b);
    t = png ? new THREE.DataTexture(png.data, png.width, png.height, THREE.RGBAFormat, THREE.UnsignedByteType)
      : new THREE.Texture(await createImageBitmap(new Blob([buf], { type: imageType(buf, mime(path)) }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' }));
  }
  t.generateMipmaps = false; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.flipY = false; t.premultiplyAlpha = false; t.colorSpace = THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 1;
  t.name = path; t.userData.exact = true; t.needsUpdate = true;
  return t;
}

export async function decodeImage(blob: Blob, path: string, s: DecodeSpec): Promise<THREE.Texture> {
  if (s.exact) return decodeExact(blob, path);
  const head = new Uint8Array(await blob.slice(0, 65536).arrayBuffer()), hdr = sniff(head) || (isHdrPath(path) ? path : '');
  let t: THREE.Texture;
  if (hdr) t = decodeHdr(await blob.arrayBuffer(), hdr, s);
  else {
    const src = new Blob([blob], { type: imageType(head.slice().buffer, mime(path)) });
    const o: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: s.flipY ? 'flipY' : 'from-image' };
    const small = (w: number, h: number): ImageBitmapOptions => ({ ...o, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
    let img: ImageBitmap;
    const dim = imageSize(head);
    if (dim) {
      const [w, h] = keptSize(dim[0], dim[1], s);
      img = await createImageBitmap(src, w === dim[0] && h === dim[1] ? o : small(w, h));
    } else {
      img = await createImageBitmap(src, o);
      const [w, h] = keptSize(img.width, img.height, s);
      if (w !== img.width || h !== img.height) { const full = img; try { img = await createImageBitmap(full, small(w, h)); } finally { full.close(); } }
    }
    t = new THREE.Texture(img);
    t.flipY = false;
    mips(t, true);
    t.colorSpace = s.srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  }
  t.wrapS = t.wrapT = s.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  t.anisotropy = s.anisotropy;
  t.name = path;
  t.needsUpdate = true;
  return t;
}

export function dropImage(t: THREE.Texture) {
  t.dispose();
  if (typeof ImageBitmap !== 'undefined' && t.image instanceof ImageBitmap) t.image.close();
}
