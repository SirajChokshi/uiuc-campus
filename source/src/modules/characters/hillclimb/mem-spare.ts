import type * as THREE from 'three/webgpu';
import { spare, spareFor, storage } from '../../../core/hillclimb/mem/spare.ts';
import type { Tables } from '../material.ts';

type Any = any;

export function spareTables(renderer: unknown, t: Tables) {
  spareFor(renderer);
  for (const x of [t.face, t.decal, t.detail, t.morph]) spare(x, renderer);
}

const leather = new WeakMap<THREE.Texture, Uint8Array>();
const LEATHER = 3;

export function spareRelief(t: THREE.DataArrayTexture) {
  const S = t.image.width, px = t.image.data as Uint8Array, h = new Uint8Array(S * S);
  for (let i = 0; i < h.length; i++) h[i] = px[(LEATHER * S * S + i) * 4 + 2];
  leather.set(t, h);
  return spare(t);
}

export const leatherOf = (t: THREE.DataArrayTexture) => leather.get(t)!;

export class GpuTable {
  readonly length: number;
  private r: Any; private t: THREE.DataTexture; private w: number;
  private parts: { at: number; d: Float32Array }[] = [];

  private constructor(r: Any, t: THREE.DataTexture) {
    this.r = r; this.t = t; this.w = t.image.width; this.length = this.w * t.image.height * 4;
  }

  static of(renderer: unknown, t: THREE.DataTexture) {
    const r = renderer as Any;
    if (!r?.backend?.isWebGPUBackend || typeof r.initTexture !== 'function' || typeof r.backend.device?.queue?.writeTexture !== 'function') return null;
    r.initTexture(t);
    if (!storage(t, r)) return null;
    const g = new GpuTable(r, t);
    spare(t, r);
    return t.source.dataReady ? null : g;
  }

  room(from: number, to: number) {
    const d = new Float32Array(Math.max(0, to - from) * 4);
    this.parts.push({ at: from, d });
    return d;
  }

  drop() { this.parts = []; }

  send() {
    const texture = storage(this.t, this.r), q = this.r.backend.device.queue, W = this.w;
    const put = (d: Float32Array, at: number, w: number, h: number) =>
      q.writeTexture({ texture, origin: [at % W, Math.floor(at / W), 0] }, d, { bytesPerRow: w * 16, rowsPerImage: h }, [w, h, 1]);
    for (const { at, d } of this.parts.splice(0)) {
      if (!texture) continue;
      const n = d.length / 4;
      let i = 0;
      while (i < n) {
        const x = (at + i) % W, left = n - i;
        const rows = x === 0 ? Math.floor(left / W) : 0, w = rows ? W : Math.min(left, W - x), h = rows || 1;
        put(d.subarray(i * 4, (i + w * h) * 4), at + i, w, h);
        i += w * h;
      }
    }
  }
}
