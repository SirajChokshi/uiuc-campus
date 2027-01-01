import * as THREE from 'three/webgpu';
import { openLine, type Line } from './cabinfit/line.ts';
import { broadTone, type Source, type ToneJob } from './hero-tone.ts';
import type { Tinting } from './tint.ts';

const REACH = 0.012;
const MOST = 512;
const LINGER = 10000, PATIENCE = 8000;

type Image = CanvasImageSource & { width: number; height: number };
const imageOf = (t: THREE.Texture) => (t.source?.data ?? t.image) as Image | undefined;

function read(t: THREE.Texture, w: number, h: number): Uint8ClampedArray | null {
  const img = imageOf(t);
  if (!img?.width || !img.height || typeof document === 'undefined') return null;
  try {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.imageSmoothingQuality = 'high';
    if (t.flipY) g.setTransform(1, 0, 0, -1, 0, h);
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    return d.length === w * h * 4 ? d : null;
  } catch { return null; }
}

function opaque(b: ImageBitmap) {
  if (typeof VideoFrame === 'undefined') return false;
  try { const f = new VideoFrame(b, { timestamp: 0 }), k = f.format; f.close(); return k === 'BGRX' || k === 'RGBX'; } catch { return false; }
}

async function source(t: THREE.Texture, w: number, h: number, file?: () => Promise<Blob | null>): Promise<Source | null> {
  const img = imageOf(t);
  if (!img?.width || !img.height) return null;
  const same = img.width === w && img.height === h, flip = t.flipY;
  try {
    if ((typeof ImageBitmap !== 'undefined' && img instanceof ImageBitmap && (same || opaque(img))) || (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement)) return { bitmap: await createImageBitmap(img), flip };
    if (file && same && typeof HTMLImageElement !== 'undefined' && img instanceof HTMLImageElement) { const f = await file(); if (f) return { file: f, flip }; }
  } catch {   }
  const pixels = read(t, w, h);
  return pixels && { pixels };
}

type Ask = { id: number; job: ToneJob };
type Answer = { id: number; out: Uint8Array | null };
let thread: Line<Ask, Answer> | null | undefined, next = 0, idle: ReturnType<typeof setTimeout> | undefined;
const waiting = new Map<number, (o: Uint8Array | null) => void>();

function line() {
  if (thread !== undefined) return thread;
  thread = openLine<Ask, Answer>(() => new Worker(new URL('./hero-tone-worker.ts', import.meta.url), { type: 'module' }));
  thread?.listen(({ id, out }) => waiting.get(id)?.(out), () => { thread = null; for (const done of [...waiting.values()]) done(null); });
  return thread;
}

function away(t: Line<Ask, Answer>, job: ToneJob): Promise<Uint8Array | null> {
  return new Promise((ok) => {
    const id = next++, late = setTimeout(() => waiting.get(id)?.(null), PATIENCE);
    clearTimeout(idle);
    waiting.set(id, (o) => {
      clearTimeout(late); waiting.delete(id); ok(o);
      if (!waiting.size) { clearTimeout(idle); idle = setTimeout(() => { if (!waiting.size && thread) { thread.close(); thread = undefined; } }, LINGER); }
    });
    const moved = [job.color, job.mask].flatMap((s): Transferable[] => ('bitmap' in s ? [s.bitmap] : 'pixels' in s ? [s.pixels.buffer as ArrayBuffer] : []));
    try { t.send({ id, job }, moved as ArrayBuffer[]); } catch { waiting.get(id)?.(null); }
  });
}

export async function heroMask(mask: THREE.Texture, src: THREE.MeshStandardMaterial, tint: Tinting, metresPerUv: number, file?: () => Promise<Blob | null>): Promise<THREE.Texture | null> {
  const img = imageOf(mask), map = src.map;
  if (!map || !img?.width || !img.height || typeof document === 'undefined') return null;
  const side = Math.max(img.width, img.height), k = Math.min(2 * MOST, Math.max(MOST, side)) / side, w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k));
  const sigma = Math.min(8, Math.max(1, (REACH / Math.max(metresPerUv, 0.2)) * w)), col = src.color ?? new THREE.Color(1, 1, 1), gain: [number, number, number] = [col.r, col.g, col.b];
  let out: Uint8Array | null = null;
  if (thread !== null && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    const [m, c] = await Promise.all([source(mask, w, h, file), source(map, w, h)]), l = m && c && line();
    if (m && c && l) out = await away(l, { color: c, mask: m, w, h, channels: tint.channels.map(({ i, lum }) => ({ i, lum })), sigma, gain });
    else for (const s of [m, c]) if (s && 'bitmap' in s) s.bitmap.close();
  }
  if (!out) {
    const m = read(mask, w, h), c = m && read(map, w, h);
    if (!m || !c) return null;
    out = broadTone(c, m, w, h, tint, sigma, gain);
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat);
  Object.assign(t, { wrapS: mask.wrapS, wrapT: mask.wrapT, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: mask.anisotropy, needsUpdate: true });
  t.userData.broad = true;
  return t;
}
