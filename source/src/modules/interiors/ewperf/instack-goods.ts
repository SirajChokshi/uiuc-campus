
import type { Mat } from '../mesher.ts';
import { GOODS_MAT } from '../v2/stock-atlas.ts';
import { goodsSheet, paintedSheet } from '../v2/stock-material.ts';
import { RETAIL_MAT } from '../v2/stock-retail.ts';

export interface GoodsJob { retail: boolean; edge: number }

const PATIENCE = 20000;

export function shrunk(img: CanvasImageSource, edge: number) {
  const g = new OffscreenCanvas(edge, edge).getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, edge, edge);
  return new Uint8Array(g.getImageData(0, 0, edge, edge).data.buffer);
}

export const sheetOf = (k: Mat): Mat => (k === RETAIL_MAT ? RETAIL_MAT : GOODS_MAT);

function away(job: GoodsJob): Promise<Uint8Array | null> {
  if (typeof Worker === 'undefined') return Promise.resolve(null);
  return new Promise((done) => {
    let w: Worker | undefined;
    const end = (px: Uint8Array | null) => { clearTimeout(timer); w?.terminate(); done(px?.length === job.edge * job.edge * 4 ? px : null); };
    const timer = setTimeout(() => end(null), PATIENCE);
    try {
      w = new Worker(new URL('./instack-goods-worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<Uint8Array | null>) => end(data);
      w.onerror = (e) => { e.preventDefault(); end(null); };
      w.onmessageerror = () => end(null);
      w.postMessage(job);
    } catch { end(null); }
  });
}

const asked = new Map<Mat, Promise<Uint8Array | null>>();

function ask(of: Mat, edge: number, into: Map<Mat, Uint8Array>) {
  let p = asked.get(of);
  if (!p) {
    const had = paintedSheet(of);
    p = (had ? Promise.resolve(shrunk(had, edge)) : away({ retail: of === RETAIL_MAT, edge })).then((px) => {
      if (px && !into.has(of)) into.set(of, px);
      asked.delete(of);
      return px;
    });
    asked.set(of, p);
  }
  return p;
}

let expected = false;
export function expectGoods(edge: number, into: Map<Mat, Uint8Array>) {
  if (expected || typeof Worker === 'undefined') return;
  expected = true;
  const next = (of: Mat) => (into.has(of) ? Promise.resolve(true) : ask(of, edge, into));
  void next(GOODS_MAT).then((ok) => { if (ok) void next(RETAIL_MAT); });
}

export async function goodsAhead(k: Mat, edge: number, into: Map<Mat, Uint8Array>): Promise<void> {
  const of = sheetOf(k);
  if (into.has(of)) return;
  await ask(of, edge, into);
  if (!into.has(of)) into.set(of, shrunk(goodsSheet(of), edge));
}
