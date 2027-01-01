import { SHEET } from '../v2/stock-atlas.ts';
import { paintGoods } from '../v2/stock-paint.ts';
import { RETAIL_H, RETAIL_W } from '../v2/stock-retail.ts';
import { paintRetail } from '../v2/stock-retail-paint.ts';

const scope = self as unknown as Worker;

scope.onmessage = ({ data: retail }: MessageEvent<boolean>) => {
  try {
    const w = retail ? RETAIL_W : SHEET, h = retail ? RETAIL_H : SHEET;
    const pen = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true }) as unknown as CanvasRenderingContext2D;
    if (retail) paintRetail(pen, new OffscreenCanvas(256, 256).getContext('2d') as unknown as CanvasRenderingContext2D);
    else paintGoods(pen);
    const px = pen.getImageData(0, 0, w, h).data;
    scope.postMessage({ w, h, px }, [px.buffer]);
  } catch { scope.postMessage(null); }
};
