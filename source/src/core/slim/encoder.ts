
import { kernel } from '../bc-kernel.ts';
import code from './encoder-wasm.ts';

type Px = Uint8Array | Uint8ClampedArray;

const KIND = { bc1: [1, 8], bc3: [3, 16], bc4: [4, 8], bc5: [5, 16] } as const;

const simd = kernel(code, (x) => {
  const at = (k: string) => (x[k] as () => number)();
  new Float64Array(x.memory.buffer, at('lin'), 256).set(Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }));
  new Uint8Array(x.memory.buffer, at('srgb'), 4096).set(Uint8Array.from({ length: 4096 }, (_, i) => { const c = i / 4095; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); }));
});

export const simdKernel = simd;

export function simdEncode(codec: keyof typeof KIND, d: Px, w: number, h: number): Uint8Array | null {
  const k = simd(), [kind, size] = KIND[codec];
  return k ? k.encode(kind, size, d, w, h) : null;
}

export function simdHalve(d: Px, w: number, h: number, srgb: boolean): Uint8Array | null {
  return simd()?.halve(d, w, h, srgb ? 1 : 0) ?? null;
}
