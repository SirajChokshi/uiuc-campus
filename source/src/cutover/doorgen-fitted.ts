import { assetUrl } from '../core/load.ts';
import type { Any } from './api.ts';

declare const __DOORGEN_FITTED__: boolean | undefined;

const FILE = 'cutover/doorgen/inmodels.pack';
const FIRST = 96 * 1024;

export const fittedStats = { shards: 0, kb: 0 };

export function packedReader(get: (lo: number, hi: number) => Promise<ArrayBuffer | null>) {
  let head: Promise<{ index: ArrayBuffer; shards: [number, number][] } | null> | undefined;
  const open = async () => {
    let b = await get(0, FIRST);
    if (!b || b.byteLength < 4) return null;
    const n = new DataView(b).getUint32(0, true);
    if (b.byteLength < 4 + n) b = await get(0, 4 + n);
    if (!b || b.byteLength < 4 + n) return null;
    const index = b.slice(4, 4 + n), shards = JSON.parse(new TextDecoder().decode(index)).shards;
    return Array.isArray(shards) ? { index, shards } : null;
  };
  return async (file: string): Promise<ArrayBuffer | null> => {
    const h = await (head ??= open().catch(() => null));
    if (!h) return null;
    const m = /fit-(\d+)\.bin$/.exec(file);
    if (!m) return h.index;
    const s = h.shards[+m[1]];
    if (!s) return null;
    const b = await get(s[0], s[0] + s[1]);
    if (b?.byteLength !== s[1]) return null;
    fittedStats.shards++; fittedStats.kb += Math.round(s[1] / 1024);
    return b;
  };
}

export function fittedReader() {
  const S = (globalThis as Any).__shipped;
  const here = S?.has ? S.has(FILE) : typeof __DOORGEN_FITTED__ !== 'undefined' && __DOORGEN_FITTED__;
  if (!here) return null;
  let whole: Promise<ArrayBuffer> | null = null;
  return packedReader(async (lo, hi) => {
    if (whole) return (await whole).slice(lo, hi);
    const r = await fetch(assetUrl(FILE), { headers: { Range: `bytes=${lo}-${hi - 1}` } });
    if (!r.ok) return null;
    if (r.status === 206) return r.arrayBuffer();
    whole = r.arrayBuffer();
    return (await whole).slice(lo, hi);
  });
}
