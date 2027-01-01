import { SHEET } from '../v2/stock-atlas.ts';
import { paintGoods } from '../v2/stock-paint.ts';
import { RETAIL_H, RETAIL_W } from '../v2/stock-retail.ts';
import { paintRetail } from '../v2/stock-retail-paint.ts';
import type { GoodsJob } from './instack-goods.ts';

const scope = self as unknown as Worker;

scope.onmessage = ({ data }: MessageEvent<GoodsJob>) => {
  try {
    const sheet = new OffscreenCanvas(data.retail ? RETAIL_W : SHEET, data.retail ? RETAIL_H : SHEET);
    const pen = sheet.getContext('2d') as unknown as CanvasRenderingContext2D;
    if (data.retail) paintRetail(pen, new OffscreenCanvas(256, 256).getContext('2d') as unknown as CanvasRenderingContext2D);
    else paintGoods(pen);
    const g = new OffscreenCanvas(data.edge, data.edge).getContext('2d', { willReadFrequently: true })!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(sheet, 0, 0, data.edge, data.edge);
    const px = new Uint8Array(g.getImageData(0, 0, data.edge, data.edge).data.buffer);
    scope.postMessage(px, [px.buffer]);
  } catch { scope.postMessage(null); }
};
