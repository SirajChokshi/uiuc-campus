import { divide } from '../modules/propfx/fracture.ts';

self.onmessage = ({ data: { pos, count, want, seed } }: MessageEvent<{ pos: Float32Array; count: number; want: number; seed: number }>) => {
  let s = (seed * 0x7fffffff) | 1;
  const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  self.postMessage(divide({ pos, count }, want, rnd));
};
