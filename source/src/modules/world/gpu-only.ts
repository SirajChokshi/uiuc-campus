import type * as THREE from 'three/webgpu';

type Pixels = { data?: ArrayBufferView | null };

function drop(t: THREE.Texture) {
  t.onUpdate = null;
  const img = t.image as Pixels | null;
  if (!img?.data || (t as THREE.CompressedTexture).isCompressedTexture) return;
  img.data = null;
  t.source.dataReady = false;
}

export function freeAfterUpload<X extends THREE.DataArrayTexture>(t: X): X {
  t.onUpdate = drop;
  return t;
}

export function freeWhenDone(t: THREE.DataArrayTexture): () => void {
  let sent = -1;
  t.onUpdate = (x) => { sent = x.version; };
  return () => { if (sent === t.version) drop(t); else freeAfterUpload(t); };
}

export const pixelsIn = (t: THREE.DataArrayTexture) => t.image.data as Uint8Array;
