
import type * as THREE from 'three/webgpu';
import { packEarly } from '../../../core/hillclimb/start/stpeak-early.ts';
import { compressTexture } from '../../../core/slim/compress.ts';

export function packLayers<X extends THREE.DataArrayTexture>(t: X, apart = 0): X {
  const offer = () => compressTexture(t, { fixed: true, apart });
  if (!t.source.dataReady) { offer(); packEarly(t); return t; }
  const free = t.onUpdate;
  if (free) { t.onUpdate = (x) => { free.call(t, x); if (!t.source.dataReady) offer(); }; packEarly(t); }
  return t;
}
