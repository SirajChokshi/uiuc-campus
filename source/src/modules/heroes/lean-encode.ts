import { chain, type Mip } from '../../core/bc7.ts';
import { decodeBC7 } from '../../core/bc7-decode.ts';
import { encodeFast } from '../../core/blocks-fast.ts';

export const FAITHFUL = 36;

export function fidelity(want: Uint8Array, got: Uint8Array, mask: number, covered: boolean) {
  let r = 0, g = 0, b = 0, a = 0;
  for (let i = 0; i < want.length; i += 4) {
    const k = covered ? want[i + 3] / 255 : 1;
    let e = (want[i] - got[i]) * k; r += e * e;
    e = (want[i + 1] - got[i + 1]) * k; g += e * e;
    e = (want[i + 2] - got[i + 2]) * k; b += e * e;
    e = want[i + 3] - got[i + 3]; a += e * e;
  }
  const worst = Math.max(mask & 1 ? r : 0, mask & 2 ? g : 0, mask & 4 ? b : 0, mask & 8 ? a : 0) / Math.max(1, want.length / 4);
  return worst > 0 ? 10 * Math.log10(65025 / worst) : 99;
}

function sample(d: Uint8Array, w: number, h: number) {
  const n = 8, rows = Math.min(h, 4 * Math.max(2, h >> 6));
  const out = new Uint8Array(n * rows * w * 4);
  for (let k = 0; k < n; k++) {
    const y = Math.max(0, Math.floor(((k + 0.5) / n) * (h - rows + 1)) & ~3);
    out.set(d.subarray(y * w * 4, (y + rows) * w * 4), k * rows * w * 4);
  }
  return { d: out, h: n * rows };
}

export async function stored(f: VideoFrame, w: number, h: number): Promise<Uint8Array | null> {
  try {
    const d = new Uint8Array(w * h * 4);
    const solid = f.format === 'RGBX' || f.format === 'BGRX';
    if ((!solid && f.format !== 'RGBA' && f.format !== 'BGRA') || f.allocationSize() !== d.length) return null;
    await f.copyTo(d);
    if (solid) for (let i = 3; i < d.length; i += 4) d[i] = 255;
    if (f.format === 'BGRA' || f.format === 'BGRX') for (let i = 0; i < d.length; i += 4) { const v = d[i]; d[i] = d[i + 2]; d[i + 2] = v; }
    return d;
  } catch { return null; } finally { f.close(); }
}

export interface LeanJob { image: ImageBitmap | VideoFrame; width: number; height: number; srgb: boolean; mask: number }

export function encodeLean(d: Uint8Array, w: number, h: number, srgb: boolean, mask: number): Mip[] | null {
  const packed = !srgb, s = sample(d, w, h), [trial] = encodeFast([{ data: s.d, width: w, height: s.h }], packed);
  if (fidelity(s.d, decodeBC7(trial.data, w, s.h), mask, (mask & 8) !== 0) < FAITHFUL) return null;
  return encodeFast(chain(d, w, h, srgb), packed);
}
