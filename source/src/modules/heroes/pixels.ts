
import type * as THREE from 'three/webgpu';
import { decodeLate } from '../../core/late-image.ts';
import { watchdog } from '../../core/awake-timer.ts';
import { isResting, lateImage, withPixels } from '../../core/shared-images.ts';

export const PIXELS_WAIT = 10000;

export async function readPixels<T>(t: THREE.Texture | null | undefined, read: (img: ImageBitmap) => T): Promise<T | undefined> {
  try {
    if (!t?.source || typeof ImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return undefined;
    const img = t.image as ImageBitmap | null;
    if (!img?.width) return undefined;
    if (img instanceof ImageBitmap) return read(img);
    if (!isResting(t.source)) return undefined;
    const file = lateImage(t.source);
    const work = file ? decodeLate(file).then((px) => { try { return read(px); } finally { px.close(); } })
      : withPixels(t.source, img, (px) => (px instanceof ImageBitmap && px.width ? read(px) : undefined));
    let stop = () => {};
    const late = new Promise<undefined>((ok) => { stop = watchdog(PIXELS_WAIT, () => { console.warn('[heroes] pixels took too long'); ok(undefined); }); });
    try { return await Promise.race([work, late]); } finally { stop(); }
  } catch (e) {
    console.warn('[heroes] pixels', e);
    return undefined;
  }
}
