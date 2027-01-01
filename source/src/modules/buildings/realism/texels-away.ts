import type * as THREE from 'three/webgpu';
import type { Texels } from '../texels.ts';

interface Backend { isWebGPUBackend?: boolean; copyTextureToBuffer?(t: THREE.Texture, x: number, y: number, w: number, h: number, layer: number): Promise<ArrayBufferView> }
interface Away { marks: Int32Array; read(slice: number): Promise<{ alb: Uint8Array<ArrayBuffer>; det: Uint8Array<ArrayBuffer> }> }

const away = new WeakMap<Texels, Away>();
export const beforeAway = new WeakMap<Texels, (t: Texels) => void>();
export const awayOf = (t: Texels): Away | undefined => away.get(t);

export function markOf(alb: Uint8Array, n: number, slice = 0) {
  const sz = n * n * 4;
  let h = 0;
  for (let i = 0; i < 64; i++) h = (Math.imul(h, 31) + alb[slice * sz + Math.floor(((i * 0.618034) % 1) * (sz / 4)) * 4 + 1]) | 0;
  return h;
}

const bytes = (v: ArrayBufferView) => new Uint8Array(v.buffer as ArrayBuffer, v.byteOffset, v.byteLength);

function release(v: ArrayBufferView | null | undefined) {
  const b = v?.buffer as (ArrayBuffer & { transfer?(n: number): ArrayBuffer }) | undefined;
  if (b instanceof ArrayBuffer && b.byteLength > 0 && v!.byteLength === b.byteLength) b.transfer?.(0);
}

export function sendAway(r: THREE.WebGPURenderer, t: Texels, { surfaces, detail, shift }: { surfaces: THREE.DataArrayTexture; detail: THREE.DataArrayTexture; shift: number }) {
  const b = r.backend as unknown as Backend | undefined, n = t.N, back = b?.copyTextureToBuffer;
  if (!b?.isWebGPUBackend || typeof back !== 'function' || away.has(t) || !t.alb.length) return;
  const both = new Set([surfaces, detail]);
  for (const x of both) r.initTexture(x);
  const marks = Int32Array.from({ length: t.layers }, (_, i) => markOf(t.alb, n, i));
  away.set(t, {
    marks,
    async read(slice) {
      const [alb, det] = (await Promise.all([back.call(b, surfaces, 0, 0, n, n, slice), back.call(b, detail, 0, 0, n, n, slice + shift)])).map(bytes);
      if (markOf(alb, n) !== marks[slice]) throw new Error('buildings: texels read back differ');
      return { alb, det };
    },
  });
  beforeAway.get(t)?.(t);
  beforeAway.delete(t);
  t.alb = t.det = new Uint8Array(0);
  for (const x of both) {
    const img = x.image as { data: ArrayBufferView };
    release(img.data);
    img.data = t.alb; x.source.dataReady = false;
  }
}
