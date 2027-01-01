import { meter } from './fzarrive-meter.ts';

self.onmessage = (e: MessageEvent<{ id: number; ch: Float32Array[]; rate: number; whole: boolean }>) => {
  const { id, ch, rate, whole } = e.data;
  (self as unknown as Worker).postMessage({ id, ...meter(ch, rate, whole) });
};
