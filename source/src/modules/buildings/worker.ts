import { bakeTexels, type TextureJob } from './texels.ts';
import { readRhythms } from './hillclimb/mem-bheap-rhythm.ts';

self.onmessage = (e: MessageEvent<TextureJob & { rhythms?: boolean }>) => {
  const t = bakeTexels(e.data), rhythms = e.data.rhythms ? readRhythms(t) : undefined;
  (self as unknown as Worker).postMessage(rhythms ? { ...t, rhythms } : t, [t.alb, t.det, t.noise, t.table].map((a) => a.buffer));
};
