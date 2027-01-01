
import type * as THREE from 'three/webgpu';
import { dropOnceSent } from '../../gpu-pixels.ts';


type Any = any;
type Pixels = ArrayBufferView;

export const spareStats = { bytes: 0, textures: 0 };

let host: Any = null;
const waiting = new Set<() => void>();
const armed = new WeakMap<THREE.Texture, (() => void) | undefined>();

export function spareFor(renderer: unknown) {
  const r = renderer as Any, b = r?.backend;
  if (host || !b?.isWebGPUBackend || [b.has, b.get, r._textures?.has, r._textures?.get].some((f) => typeof f !== 'function')) return;
  host = r;
  for (const f of waiting) f();
  waiting.clear();
}

export function storage(t: THREE.Texture, r: Any = host): Any {
  const b = r?.backend;
  if (!b?.isWebGPUBackend || !r._textures?.has?.(t) || !b.has?.(t)) return null;
  const o = r._textures.get(t), d = b.get(t);
  return o.isDefaultTexture === false && d.version === t.version && d.texture && d.textureDescriptorGPU ? d.texture : null;
}

const isCanvas = (x: Any) => typeof x?.getContext === 'function';
const bytesIn = (t: THREE.Texture) => {
  const img = t.image as Any;
  if (isCanvas(img)) return img.width * img.height * 4;
  const seen = new Set<ArrayBufferLike>();
  let n = 0;
  for (const l of [img, ...(t.mipmaps as unknown as Any[])]) {
    const d: Pixels | undefined = l?.data;
    if (d && !seen.has(d.buffer)) { seen.add(d.buffer); n += d.byteLength; }
  }
  return n;
};

export function spare<X extends THREE.Texture>(t: X, renderer?: unknown, then?: () => void): X {
  if (renderer) spareFor(renderer);
  if ((renderer && !host) || t.onUpdate || !t.source.dataReady || !t.image) return t;
  dropOnceSent(t);
  const drop = t.onUpdate!;
  const sent = () => {
    if (!storage(t)) return;
    waiting.delete(sent);
    spareStats.bytes += bytesIn(t); spareStats.textures++;
    const img = t.image as Any;
    drop.call(t, t);
    if (isCanvas(img)) img.width = img.height = 0;
    then?.();
  };
  t.onUpdate = sent;
  armed.set(t, then);
  if (host) sent(); else if (!renderer) waiting.add(sent);
  return t;
}

export function resend(t: THREE.DataTexture, copy: Uint8Array, px: Uint8Array) {
  if (t.source.dataReady && !armed.has(t)) { copy.set(px); t.needsUpdate = true; return; }
  (t.source as THREE.TextureSource<unknown>).data = { data: px, width: t.image.width, height: t.image.height };
  t.source.dataReady = true;
  t.needsUpdate = true;
  t.onUpdate = null;
  spare(t, undefined, armed.get(t));
}
