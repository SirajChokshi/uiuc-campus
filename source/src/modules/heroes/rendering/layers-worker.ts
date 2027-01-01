import { separate, type Layer } from './layers.ts';

const ctx = self as unknown as Worker;
ctx.onmessage = ({ data }: MessageEvent<{ id: number; layers: Layer[] }>) => {
  try {
    const shifts = separate(data.layers);
    ctx.postMessage({ id: data.id, shifts }, shifts.flatMap((s) => [s.at, s.by, s.idx, s.adds].filter((a) => a).map((a) => a!.buffer as ArrayBuffer)));
  } catch { ctx.postMessage({ id: data.id, shifts: null }); }
};
