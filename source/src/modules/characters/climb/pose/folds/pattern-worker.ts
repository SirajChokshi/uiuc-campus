import { EDGE, resampled } from './pattern.ts';

const px = resampled(EDGE);
(self as unknown as Worker).postMessage(px, [px.buffer as ArrayBuffer]);
