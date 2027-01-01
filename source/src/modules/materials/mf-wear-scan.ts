
import { SLICES, packMasks } from './weathering-masks.ts';

export const SCAN_ASSET = 'mf_weathering_scan';
export const SCAN_SLICE = SLICES;
const MAPS = ['scanfield', 'scanrun', 'scangrain'];

export async function withScanMasks(base: Uint8Array, n: number, e: { maps?: Record<string, string>; extra?: Record<string, unknown> } | undefined, decode: (path: string) => Promise<Uint8Array>): Promise<Uint8Array> {
  if (e?.extra?.scanwear !== 1 || !MAPS.every((k) => e.maps?.[k])) return base;
  try {
    const [f, r, g] = await Promise.all(MAPS.map((k) => decode(e.maps![k])));
    const out = new Uint8Array(base.length * 2);
    out.set(base); out.set(packMasks(n, f, r, g), base.length);
    return out;
  } catch (err) { console.warn('scanned weathering masks', err); return base; }
}
