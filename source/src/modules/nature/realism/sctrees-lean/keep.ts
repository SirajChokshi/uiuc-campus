
import type * as THREE from 'three/webgpu';
import { offerPixels } from '../../memcap/pixels.ts';
import { keepsOnGpu, once } from '../../once.ts';
import type { Pixels } from '../../pixels.ts';
import { coverOf, type Cover } from '../sctrees-pixels.ts';

interface Kept {
  store: WeakMap<THREE.Texture, Pixels>;
  again?: () => Promise<Pixels>;
  back?: Promise<void>;
  readers: number;
  sent: boolean;
  armed: boolean;
  cover?: Cover;
  packed?: boolean;
}

const kept = new WeakMap<THREE.Texture, Kept>();
let gpu: THREE.WebGPURenderer | null = null;

export function keepOn(renderer: THREE.WebGPURenderer | null | undefined) { gpu = keepsOnGpu(renderer) ? renderer! : null; }

export function remember(t: THREE.Texture, store: WeakMap<THREE.Texture, Pixels>, again?: () => Promise<Pixels>) {
  if (gpu) kept.set(t, { store, again, readers: 0, sent: false, armed: false, packed: !!(t as { isCompressedTexture?: boolean }).isCompressedTexture });
}

function letGo(t: THREE.Texture, k: Kept) {
  if (k.packed) { if (k.armed && !k.readers) offerPixels(t, k); return; }
  const px = k.store.get(t);
  if (!k.sent || k.readers || !px) return;
  if (k.again) k.cover ??= coverOf(px);
  k.store.delete(t);
}

export function disown(t: THREE.Texture) { const k = kept.get(t); if (k && !k.armed) kept.delete(t); }

export async function borrowPixels(t: THREE.Texture): Promise<(() => void) | undefined> {
  const k = kept.get(t);
  if (!k) return;
  k.readers++;
  let open = true;
  const end = () => { if (open) { open = false; k.readers--; letGo(t, k); } };
  if (k.again && !k.store.has(t)) {
    try { await (k.back ??= k.again().then((px) => { k.store.set(t, px); }).finally(() => { k.back = undefined; })); } catch (err) { end(); throw err; }
  }
  return end;
}

export function shown(t: THREE.Texture) {
  const k = kept.get(t);
  if (!k || k.armed || !gpu) return;
  k.armed = true;
  if (k.packed) { letGo(t, k); return; }
  once(gpu, t, () => { k.sent = true; letGo(t, k); });
}

export const coverFor = (t: THREE.Texture, store: WeakMap<THREE.Texture, Pixels>): Pixels | Cover | undefined => store.get(t) ?? kept.get(t)?.cover;
