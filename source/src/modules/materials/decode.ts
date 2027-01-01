import { ormSize } from './budget.ts';
import { finish, type Job } from './finish.ts';
import { summarize, type Baked } from './gen.ts';
import { reader } from './slim/lend-mat-cond-read.ts';

type MapName = 'base' | 'normal' | 'orm' | 'rough' | 'ao' | 'metal' | 'height';
export interface DecodeJob extends Omit<Job, 'baked' | 'size'> {
  blobs: Partial<Record<MapName, Blob>> & { base: Blob };
  res: number;
  exact?: boolean;
  rough: number;
  metal: number;
  directX?: boolean;
  blueHeight?: boolean;
  glazing?: boolean;
}

async function read(b: Blob | undefined, n: number, pixels: ReturnType<typeof reader>): Promise<Uint8Array | null> {
  if (!b) return null;
  const img = await createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none', resizeWidth: n, resizeHeight: n, resizeQuality: 'high' });
  return pixels(img, n);
}

export async function decodeSet(j: DecodeJob): Promise<Baked> {
  const { blobs: m, res: n } = j;
  const o = j.exact ? n : ormSize(n), pixels = reader();
  const [albedo, nrm, packed, pr, pa, pm, ph] = await Promise.all([read(m.base, n, pixels), read(m.normal, n, pixels), read(m.orm, o, pixels), read(m.rough, o, pixels), read(m.ao, o, pixels), read(m.metal, o, pixels), read(m.height, o, pixels)]);
  const A = albedo!, N = nrm ?? new Uint8Array(n * n * 4), O = packed ?? new Uint8Array(o * o * 4);
  for (let i = 0; i < A.length; i += 4) {
    A[i + 3] = 255;
    if (j.glazing) { A[i] *= 0.62; A[i + 1] *= 0.62; A[i + 2] *= 0.62; }
    if (!nrm) { N[i] = N[i + 1] = 128; N[i + 2] = 255; } else if (j.directX) N[i + 1] = 255 - N[i + 1];
    N[i + 3] = 255;
  }
  let lo = 255, hi = 0;
  for (let i = 0; i < O.length; i += 4) {
    if (!packed) { O[i] = pa ? pa[i] : 255; O[i + 1] = pr ? pr[i] : j.rough * 255; O[i + 2] = pm ? pm[i] : j.metal * 255; }
    if (j.glazing) O[i + 2] = Math.max(O[i + 2], 178);
    if (packed && j.blueHeight) { O[i + 3] = O[i + 2]; O[i + 2] = j.metal * 255; continue; }
    if (ph) O[i + 3] = ph[i]; else { if (O[i] < lo) lo = O[i]; if (O[i] > hi) hi = O[i]; }
  }
  if (!ph && !(packed && j.blueHeight)) {
    const k = hi - lo > 8 ? 255 / (hi - lo) : 0;
    for (let i = 0; i < O.length; i += 4) O[i + 3] = k ? (O[i] - lo) * k : 128;
  }
  return finish({ name: j.name, key: j.key, mode: j.mode, baked: summarize(n, A, N, O) }).baked;
}
