import { leapWaveTexels } from './water-leap-waves.ts';

self.onmessage = (e: MessageEvent<number>) => {
  const d = leapWaveTexels(e.data);
  (self as unknown as Worker).postMessage(d, [d.buffer as ArrayBuffer]);
};
