import * as THREE from 'three/webgpu';
import { fitTexture } from '../../core/assets.ts';
import { fetchEarly } from '../../core/preload-fetch.ts';
import { tripDecodeFirst } from '../../core/seamless/tripload-decode.ts';
import { uploadsSettled } from '../../core/held-uploads.ts';
import type { Ctx } from '../../core/types.ts';
import { T, type N } from './hifi-reflect.ts';
import { keepLightMap } from './hillclimb/mem-home.ts';
import type { Encoding } from './hifi-spec.ts';
import { samplerOf, type MapPixels } from './preload-light.ts';
import type { P3 } from './meta.ts';

const SIDE = 256;
const CAP = { low: 512, medium: 1024, high: 2048, ultra: 4096 };

export interface LightMap { tex: THREE.Texture; sample(u: number, v: number): P3; free(): void;   pixels?: MapPixels }

function sampled(pixels: MapPixels) { return { pixels, sample: samplerOf(pixels) }; }

async function readBack(r: THREE.WebGPURenderer, tex: THREE.Texture) {
  await uploadsSettled();
  const rt = new THREE.RenderTarget(SIDE, SIDE, { depthBuffer: false }), mat = new THREE.MeshBasicNodeMaterial();
  const was = tex.colorSpace; tex.colorSpace = THREE.NoColorSpace;
  const node: N = T.texture(tex, T.uv());
  mat.fragmentNode = node; mat.blending = THREE.NoBlending;
  const prev = r.getRenderTarget();
  try {
    r.setRenderTarget(rt);
    new THREE.QuadMesh(mat).render(r);
    r.setRenderTarget(prev);
    return (await r.readRenderTargetPixelsAsync(rt, 0, 0, SIDE, SIDE)) as Uint8Array;
  } finally { r.setRenderTarget(prev); tex.colorSpace = was; tex.dispose(); mat.dispose(); rt.dispose(); }
}

const flipped = (ctx: Ctx) => ctx.renderer.coordinateSystem !== THREE.WebGPUCoordinateSystem;

export async function loadLightMap(ctx: Ctx, path: string, enc: Encoding, ch: number, got?: Blob): Promise<LightMap | null> {
  let read = false;
  try {
    let blob = got;
    if (!blob) {
      const res = await fetchEarly(ctx.assets, path);
      if (res.status === 404 || res.status === 410) read = true;
      if (!res.ok) throw new Error(`${path}: ${res.status}`);
      blob = await res.blob();
    }
    read = true; lost.delete(path);
    const opts: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: 'none' };
    let img: ImageBitmap;
    try { img = await (got ? tripDecodeFirst(blob, opts) : createImageBitmap(blob, opts)); } catch {
      const t = await ctx.assets.texture(path, false);
      if (!t) return null;
      const own = t.clone(); own.flipY = t.flipY; own.channel = ch; own.colorSpace = THREE.NoColorSpace; own.needsUpdate = true;
      const px = await readBack(ctx.renderer, own);
      if (enc === 'srgb') { own.colorSpace = THREE.SRGBColorSpace; own.needsUpdate = true; }
      return { tex: own, ...sampled({ px, w: SIDE, h: SIDE, enc, flip: flipped(ctx) }), free: () => own.dispose() };
    }
    const [w, h] = fitTexture(img.width, img.height, CAP[ctx.config.quality] ?? 2048);
    if (w !== img.width) { const big = img; img = await createImageBitmap(big, { ...opts, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); big.close(); }
    const tex = new THREE.Texture(img);
    tex.flipY = false; tex.premultiplyAlpha = false; tex.channel = ch; tex.colorSpace = enc === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace; tex.needsUpdate = true;
    let from: MapPixels;
    if (enc === 'rgbm') from = { px: await readBack(ctx.renderer, tex), w: SIDE, h: SIDE, enc, flip: flipped(ctx) };
    else {
      const c = document.createElement('canvas'); c.width = c.height = SIDE;
      const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(img, 0, 0, SIDE, SIDE);
      from = { px: g.getImageData(0, 0, SIDE, SIDE).data, w: SIDE, h: SIDE, enc, flip: false };
    }
    return { tex, ...sampled(from), free: keepLightMap(ctx.renderer, tex, blob, opts) };
  } catch (e) { if (!read) lost.add(path); console.warn('[homes] lightmap', path, e); return null; }
}

const lost = new Set<string>();
export const lightLost = (path: string) => lost.has(path);
