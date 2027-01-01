
import type * as THREE from 'three/webgpu';
import type { Holder } from '../../../core/memcap/index.ts';
import type { Pixels } from '../pixels.ts';
import { coverOf, type Cover } from '../realism/sctrees-pixels.ts';

export interface KeptPixels { store: WeakMap<THREE.Texture, Pixels>; again?: () => Promise<Pixels>; readers: number; cover?: Cover }

const SLICE = 2;

const settled = new Map<THREE.Texture, KeptPixels>();
const watched = new WeakSet<THREE.Texture>();

function forget(e: { target: THREE.Texture }) { settled.delete(e.target); }

export function offerPixels(t: THREE.Texture, k: KeptPixels) {
  if (!k.store.has(t)) return;
  settled.delete(t); settled.set(t, k);
  if (!watched.has(t)) { watched.add(t); t.addEventListener('dispose', forget); }
}

const size = (t: THREE.Texture, k: KeptPixels) => k.store.get(t)?.data.byteLength ?? 0;

export function pixelBytes() {
  let n = 0;
  for (const [t, k] of settled) n += size(t, k);
  return n;
}

export function shedPixels(want: number, slice = SLICE) {
  const t0 = performance.now();
  let got = 0;
  for (const [t, k] of settled) {
    if (got >= want || (got > 0 && performance.now() - t0 > slice)) break;
    if (k.readers) continue;
    settled.delete(t);
    const px = k.store.get(t);
    if (!px) continue;
    let n = px.data.byteLength;
    if (k.again && !k.cover) { k.cover = coverOf(px); n -= k.cover.bits.byteLength; }
    k.store.delete(t);
    got += n;
  }
  return got;
}

export const pixelHolder: Holder = { name: 'nature.pixels', tiers: ['spare'], held: () => ({ cpu: pixelBytes() }), evict: (_t, want) => shedPixels(want) };
