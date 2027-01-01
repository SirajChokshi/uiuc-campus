
import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';

export const libraryStats = { dropped: 0, bytes: 0, read: 0 };

const FIXED = /\.(albedo|normal)$/;

function mean(d: Uint8Array) {
  const s = [0, 0, 0, 0], step = Math.max(1, Math.floor(d.length / 4 / 1024)) * 4;
  let n = 0;
  for (let i = 0; i < d.length; i += step, n++) for (let c = 0; c < 4; c++) s[c] += d[i + c];
  return s.map((v) => Math.round(v / n));
}

function emptied(img: Any, px: number[]) {
  Object.defineProperty(img, 'data', {
    enumerable: true, configurable: true,
    get() {
      libraryStats.read++;
      const d = new Uint8Array(img.width * img.height * 4);
      new Uint32Array(d.buffer).fill(new Uint32Array(Uint8Array.from(px).buffer)[0]);
      Object.defineProperty(img, 'data', { value: d, writable: true, enumerable: true, configurable: true });
      return d;
    },
    set(v: Uint8Array) { Object.defineProperty(img, 'data', { value: v, writable: true, enumerable: true, configurable: true }); },
  });
}

const stay = () => {};

export function libraryKeeper(renderer: unknown): ((t: THREE.Texture, list: readonly THREE.Texture[]) => boolean) | null {
  const r = renderer as Any, T = r?._textures, be = r?.backend;
  if (!be?.isWebGPUBackend || typeof T?.has !== 'function' || typeof be.has !== 'function') return null;
  const passing = new Set<string>();
  let last: readonly THREE.Texture[] | null = null;
  return (x, list) => {
    const t = x as Any;
    if (list !== last) { last = list; for (const o of list) if (o.userData?.standIn) passing.add(o.name.replace(/\.normal$/, '')); }
    const m = FIXED.exec(t.name ?? '');
    if (!m || t.isDataTexture !== true || t.onUpdate || passing.has(t.name.slice(0, m.index))) return false;
    if (!T.has(t) || !be.has(t)) return false;
    const o = T.get(t), d = be.get(t), img = t.image, px = Object.getOwnPropertyDescriptor(img, 'data')?.value;
    if (o.isDefaultTexture !== false || o.version !== t.version || d.version !== t.version || !d.texture || !(px instanceof Uint8Array)) return false;
    libraryStats.dropped++; libraryStats.bytes += px.byteLength;
    emptied(img, mean(px));
    t.source.dataReady = false;
    t.dispose = stay;
    return true;
  };
}
