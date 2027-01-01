import * as THREE from 'three/webgpu';
import { openLine, type Line } from '../../cabinfit/line.ts';
import { growStrands } from './flyaways.ts';
import { strandPixels } from './strand-pixels.ts';

const EDGE = 640;

type Ask = { id: number; px: Uint8ClampedArray; w: number; h: number };
type Answer = { id: number; out: Uint8Array | null };
let thread: Line<Ask, Answer> | null | undefined, next = 0;
const waiting = new Map<number, (o: Uint8Array | null) => void>();
function line() {
  if (thread !== undefined) return thread;
  thread = openLine<Ask, Answer>(() => new Worker(new URL('./strand-worker.ts', import.meta.url), { type: 'module' }));
  thread?.listen(({ id, out }) => { waiting.get(id)?.(out); waiting.delete(id); }, () => {
    thread = null;
    for (const w of waiting.values()) w(null);
    waiting.clear();
  });
  return thread;
}
function bake(px: Uint8ClampedArray, w: number, h: number): Promise<Uint8Array | null> {
  const t = line();
  if (!t) return Promise.resolve(strandPixels(px, w, h));
  return new Promise((done) => {
    const id = next++;
    waiting.set(id, done);
    try { t.send({ id, px, w, h }, [px.buffer as ArrayBuffer]); } catch { waiting.delete(id); done(null); }
  });
}

interface Baked { map: THREE.DataTexture | null; done: Promise<void> }
const maps = new WeakMap<object, Baked>(), worn = new WeakMap<THREE.BufferGeometry, Baked>();

let baking = false;
export const bakeStrandsWhen = (on: boolean) => { baking = on; };

const growing = new WeakSet<THREE.BufferGeometry>();

export function bakeStrands(geo: THREE.BufferGeometry, map: THREE.Texture | null | undefined, soft = false) {
  const b = baking ? strandMap(map) : null;
  if (!b) return;
  worn.set(geo, b);
  if (soft) growing.add(geo);
}

export function settleStrands(geos: THREE.BufferGeometry[]): Promise<unknown> | null {
  const all = geos.flatMap((g) => {
    const b = worn.get(g);
    return b ? [b.done.then(() => { if (b.map && growing.delete(g)) growStrands(g, b.map); })] : [];
  });
  return all.length ? Promise.all(all) : null;
}

export const strandsOf = (geo: THREE.BufferGeometry): THREE.DataTexture | null => worn.get(geo)?.map ?? null;

function strandMap(map: THREE.Texture | null | undefined): Baked | null {
  const img = (map?.source?.data ?? map?.image) as (CanvasImageSource & { width: number; height: number }) | undefined;
  if (!map || !img?.width || !img.height || typeof document === 'undefined' || (map as THREE.CompressedTexture).isCompressedTexture) return null;
  const key = map.source ?? map, had = maps.get(key);
  if (had) return had;
  const k = Math.min(1, EDGE / Math.max(img.width, img.height)), W = Math.max(16, Math.round(img.width * k)), H = Math.max(16, Math.round(img.height * k));
  const b: Baked = { map: null, done: Promise.resolve() };
  maps.set(key, b);
  try {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, W, H);
    b.done = bake(g.getImageData(0, 0, W, H).data, W, H).then((px) => {
      if (!px) return;
      const t = new THREE.DataTexture(px, W, H);
      t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
      t.wrapS = map.wrapS; t.wrapT = map.wrapT; t.flipY = map.flipY; t.needsUpdate = true;
      map.addEventListener('dispose', () => t.dispose());
      b.map = t;
    }, () => {   });
  } catch {   }
  return b;
}
