
import type { Item } from '../furnish.ts';
import { fixture } from '../gen/brands-fixtures.ts';
import { Mesher, type Mat } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import { GLASS_MAT, GOODS_MAT } from '../v2/stock-atlas.ts';
import { adoptSheet, isGoods, paintedSheet } from '../v2/stock-material.ts';
import { RETAIL_MAT } from '../v2/stock-retail.ts';
import { drawHeld } from '../v2/tpl-shops-held.ts';

const PATIENCE = 8000;
const PROBES = 8;

export const goodsStats = { asked: 0, painted: 0, failed: 0 };
const coming = new Map<Mat, Promise<void>>();
const failed = new Set<Mat>();
const sheetOf = (k: Mat): Mat => (k === RETAIL_MAT ? RETAIL_MAT : GOODS_MAT);
const can = () => typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined' && typeof document !== 'undefined';

type Painted = { w: number; h: number; px: Uint8ClampedArray<ArrayBuffer> } | null;

function paint(k: Mat): Promise<void> {
  let p = coming.get(k);
  if (p) return p;
  goodsStats.asked++;
  p = new Promise<void>((ok) => {
    let w: Worker | undefined;
    const end = (got: Painted) => {
      clearTimeout(t); w?.terminate(); coming.delete(k);
      if (got?.px && got.px.length === got.w * got.h * 4) {
        const c = document.createElement('canvas'); c.width = got.w; c.height = got.h;
        c.getContext('2d', { willReadFrequently: true })!.putImageData(new ImageData(got.px, got.w, got.h), 0, 0);
        adoptSheet(k, c); goodsStats.painted++;
      } else { failed.add(k); goodsStats.failed++; }
      ok();
    };
    const t = setTimeout(() => end(null), PATIENCE);
    try {
      w = new Worker(new URL('./walkin-quick-goods-worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<Painted>) => end(data);
      w.onerror = (e) => { e.preventDefault(); end(null); };
      w.postMessage(k === RETAIL_MAT);
    } catch { end(null); }
  });
  coming.set(k, p);
  return p;
}

const wanted = (k: Mat) => !paintedSheet(k) && !failed.has(k);

export function* sheetsFor(plan: Pick<Plan, 'items'>): Generator<void, Set<Mat>> {
  const out = new Set<Mat>(), seen = new Set<string>(), none = { add: () => [0, 0, 1, 1] as [number, number, number, number] };
  for (const it of plan.items as (Item & { fix?: string })[]) {
    if (!it.fix || it.model) continue;
    const kind = it.fix.split(/[~|:]/).slice(0, 2).join('~');
    if (seen.has(kind)) continue;
    seen.add(kind);
    const M = new Mesher();
    try { drawHeld(plan as Plan); fixture(M, it, none, false); } catch {   }
    for (const k of M.bufs.keys()) if (isGoods(k) && k !== GLASS_MAT && wanted(sheetOf(k))) out.add(sheetOf(k));
    if (out.size === 2 || seen.size >= PROBES) break;
    yield;
  }
  return out;
}

export async function goodsEarly(plan: Plan, all: <T>(s: Generator<void, T>) => Promise<T>) {
  if (!can() || (!wanted(GOODS_MAT) && !wanted(RETAIL_MAT))) return;
  for (const k of await all(sheetsFor(plan))) void paint(k);
}

export function goodsComing(k: Mat): Promise<void> | undefined {
  const s = sheetOf(k);
  return can() && wanted(s) ? paint(s) : undefined;
}
