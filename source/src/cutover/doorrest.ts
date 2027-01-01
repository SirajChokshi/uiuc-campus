
import { closed } from '../core/doorrest-ahead.ts';
import type { Any } from './api.ts';

export interface Refused { refused: number; last?: string }

const BLANK = [{ data: new Uint8Array(16), width: 4, height: 4 }];

export function refuseClosed(r: Any): Refused | null {
  const T = r?._textures, stats: Refused = { refused: 0 };
  if (r?.backend?.isWebGPUBackend !== true || typeof T?.updateTexture !== 'function' || typeof T.get !== 'function') return null;
  const update = T.updateTexture;
  T.updateTexture = function (t: Any, o?: Any) {
    if (t?.isCompressedTexture !== true || !t.version || !closed(t)) return update.call(this, t, o);
    const d = T.get(t);
    if (d.initialized === true) { d.version = t.version; return d.generation; }
    stats.refused++; stats.last = t.name;
    const src = t.source, was = src.data, mips = t.mipmaps;
    src.data = { width: 4, height: 4 }; t.mipmaps = BLANK;
    try { return update.call(this, t, o); } finally { src.data = was; t.mipmaps = mips; }
  };
  return stats;
}
