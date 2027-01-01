
import type * as THREE from 'three/webgpu';
import { uploadable } from '../../../core/kept-images.ts';
import { mapsOf } from '../realism/proprender-mesh.ts';

export const SPARED = 64 << 20;

type Pic = { width?: number; height?: number; close?: unknown; data?: unknown };

function gpuOnly(t: THREE.Texture) {
  const d = t.source?.data as Pic | undefined;
  return !!d?.width && !!d.height && !d.data && typeof d.close !== 'function' && uploadable(t);
}

export class SparedSkins {
  bytes = 0;
  private limit: number;
  private held = new Map<THREE.Material, { list: THREE.Texture[]; bytes: number }>();
  constructor(limit = SPARED) { this.limit = limit; }

  drop(m: THREE.Material) {
    if (this.held.has(m)) return;
    const list: THREE.Texture[] = [], seen = new Set<object>();
    let bytes = 0;
    for (const [, t] of mapsOf(m)) {
      if (!gpuOnly(t)) { t.dispose(); continue; }
      if (list.includes(t)) continue;
      const d = t.source.data as Pic, n = seen.has(t.source) ? 0 : d.width! * d.height! * 4;
      if (this.bytes + bytes + n > this.limit) { t.dispose(); continue; }
      seen.add(t.source); list.push(t); bytes += n;
    }
    if (list.length) { this.held.set(m, { list, bytes }); this.bytes += bytes; }
  }

  wear(m: THREE.Material) { this.take(m); }

  free(m: THREE.Material) { for (const t of this.take(m) ?? []) t.dispose(); }

  private take(m: THREE.Material) {
    const h = this.held.get(m);
    if (h) { this.held.delete(m); this.bytes -= h.bytes; }
    return h?.list;
  }
}
